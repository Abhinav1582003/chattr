import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { Peer } from 'peerjs'
import { deleteRecord, getAllRecords, getRecord, putRecord, clearStore } from '../services/database/db'
import { APP_CONFIG } from '../constants/config'
import { useAuth } from './AuthContext'

const ChatContext = createContext(null)
const REMOVED_PEERS_RECORD = 'removed_peers'
const ATTACHMENT_CHUNK_SIZE = 12 * 1024
const MAX_DATA_CHANNEL_BUFFER = 1024 * 1024

async function sendMessagePayload(connection, message) {
  connection.send({ type: 'message', message })

  for (const attachmentId of message.attachmentIds || []) {
    const attachment = await getRecord('attachments', attachmentId)
    if (!attachment?.blob || attachment.size > APP_CONFIG.maxAttachmentSize) throw new Error('Attachment is unavailable or too large.')

    connection.send({
      type: 'attachment-start',
      messageId: message.id,
      attachmentId,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      size: attachment.size,
    })

    for (let offset = 0; offset < attachment.size; offset += ATTACHMENT_CHUNK_SIZE) {
      while (connection.open && connection.dataChannel?.bufferedAmount > MAX_DATA_CHANNEL_BUFFER) {
        await new Promise((resolve) => window.setTimeout(resolve, 25))
      }
      if (!connection.open) throw new Error('Connection closed during attachment transfer.')
      const chunk = await attachment.blob.slice(offset, offset + ATTACHMENT_CHUNK_SIZE).arrayBuffer()
      connection.send({ type: 'attachment-chunk', attachmentId, offset, chunk: new Uint8Array(chunk) })
    }

    connection.send({ type: 'attachment-end', messageId: message.id, attachmentId })
  }
}

function getPeerId(friend) {
  if (friend.peerId) return friend.peerId
  try {
    const invitation = JSON.parse(friend.invitationId)
    return invitation.peerId || invitation.userId || null
  } catch {
    return null
  }
}

export function ChatProvider({ children }) {
  const { profile } = useAuth()
  const [friends, setFriends] = useState([])
  const [conversations, setConversations] = useState([])
  const [loading, setLoading] = useState(true)
  const [peerStatusState, setPeerStatusState] = useState({ profileId: null, status: 'starting' })
  const [connectionStates, setConnectionStates] = useState({})
  const [messagesRevision, setMessagesRevision] = useState(0)
  const peerRef = useRef(null)
  const connectionsRef = useRef(new Map())
  const connectionTimeoutsRef = useRef(new Map())
  const connectingFriendIdsRef = useRef(new Set())
  const pendingConnectionsRef = useRef(new Map())
  const pendingFriendIdsRef = useRef(new Set())
  const pendingFlushRef = useRef(new Set())
  const incomingAttachmentsRef = useRef(new Map())
  const attachConnectionRef = useRef(null)
  const friendsRef = useRef(friends)
  const profileRef = useRef(profile)
  const peerStatus = profile?.id
    ? peerStatusState.profileId === profile.id ? peerStatusState.status : 'connecting'
    : 'offline'

  useEffect(() => {
    friendsRef.current = friends
    profileRef.current = profile
  }, [friends, profile])

  useEffect(() => {
    let active = true
    Promise.all([getAllRecords('friends'), getAllRecords('conversations'), getAllRecords('pending_messages')])
      .then(([friendRows, conversationRows, pendingMessages]) => {
        if (!active) return
        setFriends(friendRows)
        setConversations(conversationRows)
        setConnectionStates({})
        pendingFriendIdsRef.current = new Set(pendingMessages.map((message) => message.conversationId))
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [profile?.id])

  useEffect(() => {
    if (!profile?.id) return undefined

    const peer = new Peer(profile.id, { host: '0.peerjs.com', port: 443, path: '/', secure: true })
    const activeConnections = connectionsRef.current
    const pendingConnections = pendingConnectionsRef.current
    const connectingFriendIds = connectingFriendIdsRef.current
    const connectionTimeouts = connectionTimeoutsRef.current
    peerRef.current = peer

    async function flushPendingMessages(connection, friend) {
      if (pendingFlushRef.current.has(friend.id)) return
      pendingFlushRef.current.add(friend.id)
      try {
        const pending = (await getAllRecords('pending_messages'))
          .filter((entry) => entry.conversationId === friend.id)
        await Promise.all(pending.map(async (item) => {
          await putRecord('pending_messages', { ...item, status: 'sent' })
          if (item.kind !== 'seen_receipt' && item.payload) {
            await putRecord('messages', { ...item.payload, deliveryStatus: 'sent' })
          }
        }))

        for (let index = 0; index < pending.length; index += 1) {
          if (!connection.open) break
          try {
            const item = pending[index]
            if (item.kind === 'seen_receipt') {
              connection.send({ type: 'seen', messageId: item.messageId })
              await deleteRecord('pending_messages', item.id)
            } else {
              await sendMessagePayload(connection, item.payload)
            }
          } catch {
            await Promise.all(pending.slice(index).map(async (item) => {
              await putRecord('pending_messages', { ...item, status: 'pending' })
              if (item.kind !== 'seen_receipt' && item.payload) {
                await putRecord('messages', { ...item.payload, deliveryStatus: 'pending' })
              }
            }))
            break
          }
        }
        const remaining = await getAllRecords('pending_messages')
        if (!remaining.some((item) => item.conversationId === friend.id)) pendingFriendIdsRef.current.delete(friend.id)
        setMessagesRevision((revision) => revision + 1)
      } catch {
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
      } finally {
        pendingFlushRef.current.delete(friend.id)
      }
    }

    function attachConnection(connection, friend) {
      const current = connectionsRef.current.get(friend.id)
      if (current && current !== connection) {
        const localId = profileRef.current?.id || ''
        const preferredInitiator = localId.localeCompare(connection.peer) < 0 ? localId : connection.peer
        if (current.metadata?.initiatorId === preferredInitiator) {
          connection.close()
          return
        }
        if (connection.metadata?.initiatorId !== preferredInitiator) {
          connection.close()
          return
        }
        current.close()
      }
      connectionsRef.current.set(friend.id, connection)
      connectingFriendIds.add(friend.id)
      setConnectionStates((current) => ({ ...current, [friend.id]: 'connecting' }))

      const timeout = window.setTimeout(() => {
        if (connectionsRef.current.get(friend.id) !== connection || connection.open) return
        connectionsRef.current.delete(friend.id)
        connectingFriendIds.delete(friend.id)
        connectionTimeouts.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
        connection.close()
      }, 12000)
      connectionTimeouts.set(friend.id, timeout)

      let openHandled = false
      const handleOpen = () => {
        if (openHandled) return
        openHandled = true
        window.clearTimeout(connectionTimeouts.get(friend.id))
        connectionTimeouts.delete(friend.id)
        connectingFriendIds.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'connected' }))
        flushPendingMessages(connection, friend)
      }
      connection.on('open', handleOpen)

      async function acknowledgeReceivedMessage(messageId) {
        try {
          const message = await getRecord('messages', messageId)
          if (!message) return
          const attachments = await Promise.all((message.attachmentIds || []).map((id) => getRecord('attachments', id)))
          if (attachments.some((attachment) => !attachment)) return
          const wasSeen = window.location.pathname === `/chats/${friend.id}`
          await putRecord('messages', { ...message, deliveryStatus: wasSeen ? 'seen' : 'delivered' })
          connection.send({ type: 'ack', messageId })
          if (wasSeen) connection.send({ type: 'seen', messageId })
          setMessagesRevision((revision) => revision + 1)
        } catch {}
      }

      connection.on('data', (data) => {
        if (data?.type === 'attachment-start') {
          const validType = data.mimeType === 'application/pdf' || data.mimeType?.startsWith('image/')
          if (typeof data.attachmentId !== 'string' || typeof data.messageId !== 'string' ||
              typeof data.fileName !== 'string' || data.fileName.length > 255 || !validType ||
              !Number.isInteger(data.size) || data.size < 0 || data.size > APP_CONFIG.maxAttachmentSize) return
          incomingAttachmentsRef.current.set(data.attachmentId, {
            peerId: connection.peer,
            messageId: data.messageId,
            fileName: data.fileName,
            mimeType: data.mimeType,
            size: data.size,
            receivedSize: 0,
            chunks: [],
          })
          return
        }

        if (data?.type === 'attachment-chunk') {
          const transfer = incomingAttachmentsRef.current.get(data.attachmentId)
          const chunk = data.chunk
          if (!transfer || transfer.peerId !== connection.peer || data.offset !== transfer.receivedSize) return
          const bytes = chunk instanceof Uint8Array
            ? chunk
            : chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : null
          if (!bytes || transfer.receivedSize + bytes.byteLength > transfer.size) {
            incomingAttachmentsRef.current.delete(data.attachmentId)
            return
          }
          transfer.chunks.push(bytes)
          transfer.receivedSize += bytes.byteLength
          return
        }

        if (data?.type === 'attachment-end') {
          const transfer = incomingAttachmentsRef.current.get(data.attachmentId)
          if (!transfer || transfer.peerId !== connection.peer || transfer.messageId !== data.messageId || transfer.receivedSize !== transfer.size) {
            incomingAttachmentsRef.current.delete(data.attachmentId)
            return
          }
          incomingAttachmentsRef.current.delete(data.attachmentId)
          void putRecord('attachments', {
            id: data.attachmentId,
            fileName: transfer.fileName,
            mimeType: transfer.mimeType,
            size: transfer.size,
            blob: new Blob(transfer.chunks, { type: transfer.mimeType }),
            createdAt: Date.now(),
          }).then(() => acknowledgeReceivedMessage(data.messageId)).catch(() => {})
          return
        }

        if (data?.type === 'message') {
          void (async () => {
            if (typeof data.message?.content !== 'string' || data.message.content.length > 50000) return
            const attachmentIds = Array.isArray(data.message.attachmentIds)
              ? data.message.attachmentIds.filter((id) => typeof id === 'string').slice(0, 4)
              : []
            const previousConversation = await getRecord('conversations', friend.id)
            const conversationIsOpen = window.location.pathname === `/chats/${friend.id}`
            const incoming = {
              ...data.message,
              attachmentIds,
              conversationId: friend.id,
              senderId: connection.peer,
              receiverId: profileRef.current?.id,
              deliveryStatus: attachmentIds.length ? 'receiving' : conversationIsOpen ? 'seen' : 'delivered',
            }
            await putRecord('messages', incoming)
            const conversation = {
              id: friend.id,
              friendId: friend.id,
              lastMessage: incoming.content || (incoming.fileName ? `Attachment: ${incoming.fileName}` : 'Attachment'),
              lastMessageAt: incoming.timestamp || Date.now(),
              unreadCount: conversationIsOpen ? 0 : (previousConversation?.unreadCount || 0) + 1,
              createdAt: incoming.timestamp || Date.now(),
            }
            await putRecord('conversations', conversation)
            setConversations((current) => [...current.filter((item) => item.friendId !== friend.id), conversation])
            if (attachmentIds.length) await acknowledgeReceivedMessage(incoming.id)
            else {
              connection.send({ type: 'ack', messageId: incoming.id })
              if (conversationIsOpen) connection.send({ type: 'seen', messageId: incoming.id })
            }
            setMessagesRevision((revision) => revision + 1)
          })().catch(() => {})
          return
        }

        if (data?.type === 'ack' && typeof data.messageId === 'string') {
          void (async () => {
            const message = await getRecord('messages', data.messageId)
            if (message && message.deliveryStatus !== 'seen') await putRecord('messages', { ...message, deliveryStatus: 'delivered' })
            await deleteRecord('pending_messages', data.messageId).catch(() => {})
            const pendingMessages = await getAllRecords('pending_messages')
            if (!pendingMessages.some((item) => item.conversationId === friend.id)) pendingFriendIdsRef.current.delete(friend.id)
            setMessagesRevision((revision) => revision + 1)
          })().catch(() => {})
          return
        }

        if (data?.type === 'seen' && typeof data.messageId === 'string') {
          void (async () => {
            const message = await getRecord('messages', data.messageId)
            if (message?.senderId === profileRef.current?.id) {
              await putRecord('messages', { ...message, deliveryStatus: 'seen' })
              await deleteRecord('pending_messages', message.id).catch(() => {})
              setMessagesRevision((revision) => revision + 1)
            }
          })().catch(() => {})
        }
      })

      connection.on('close', () => {
        if (connectionsRef.current.get(friend.id) !== connection) return
        connectionsRef.current.delete(friend.id)
        window.clearTimeout(connectionTimeouts.get(friend.id))
        connectionTimeouts.delete(friend.id)
        connectingFriendIds.delete(friend.id)
        for (const [attachmentId, transfer] of incomingAttachmentsRef.current) {
          if (transfer.peerId === connection.peer) incomingAttachmentsRef.current.delete(attachmentId)
        }
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
      })
      connection.on('error', () => {
        if (connectionsRef.current.get(friend.id) !== connection) return
        connectionsRef.current.delete(friend.id)
        window.clearTimeout(connectionTimeouts.get(friend.id))
        connectionTimeouts.delete(friend.id)
        connectingFriendIds.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
        connection.close()
      })
      if (connection.open) handleOpen()
    }

    attachConnectionRef.current = attachConnection
    peer.on('open', () => {
      setPeerStatusState({ profileId: profile.id, status: 'online' })
      for (const friend of pendingConnections.values()) {
        const peerId = getPeerId(friend)
        if (!peerId) continue
        const connection = peer.connect(peerId, {
          serialization: 'binary',
          reliable: true,
          metadata: { profileId: profile.id, name: profileRef.current?.displayName, initiatorId: profile.id },
        })
        attachConnection(connection, friend)
      }
      pendingConnections.clear()
    })
    peer.on('connection', async (connection) => {
      const removedPeers = await getRecord('connection_metadata', REMOVED_PEERS_RECORD)
      if (removedPeers?.peerIds?.includes(connection.peer)) {
        connection.close()
        return
      }
      let friend = friendsRef.current.find((item) => getPeerId(item) === connection.peer)
      const metadata = connection.metadata
      let newFriend = false
      if (!friend && metadata?.profileId === connection.peer && typeof metadata.name === 'string' && metadata.name.trim()) {
        friend = {
          id: crypto.randomUUID(),
          displayName: metadata.name.trim().slice(0, 80),
          avatar: null,
          invitationId: null,
          peerId: connection.peer,
          connectionStatus: 'not_connected',
          createdAt: Date.now(),
        }
        newFriend = true
      }
      if (!friend) {
        connection.close()
        return
      }
      if (newFriend) {
        friendsRef.current = [...friendsRef.current, friend]
        setFriends((current) => [...current.filter((item) => getPeerId(item) !== connection.peer), friend])
      }
      attachConnection(connection, friend)
      if (newFriend) await putRecord('friends', friend)
    })
    peer.on('disconnected', () => setPeerStatusState({ profileId: profile.id, status: 'disconnected' }))
    peer.on('error', (error) => {
      const status = error?.type === 'peer-unavailable' ? 'online' : 'offline'
      setPeerStatusState({ profileId: profile.id, status })
    })

    return () => {
      activeConnections.clear()
      connectionTimeouts.forEach((timeout) => window.clearTimeout(timeout))
      connectionTimeouts.clear()
      pendingConnections.clear()
      pendingFriendIdsRef.current.clear()
      connectingFriendIds.clear()
      peer.destroy()
    }
  }, [profile?.id])

  async function clearChatData() {
    await Promise.all(['conversations', 'messages', 'attachments', 'pending_messages'].map(clearStore))
    setConversations([])
    setMessagesRevision((revision) => revision + 1)
  }

  const markConversationRead = useCallback(async (friendId) => {
    const [conversation, rows] = await Promise.all([
      getRecord('conversations', friendId),
      getAllRecords('messages'),
    ])
    if (conversation?.unreadCount) {
      const updated = { ...conversation, unreadCount: 0 }
      await putRecord('conversations', updated)
      setConversations((current) => current.map((item) => item.id === friendId ? updated : item))
    }

    const friend = friendsRef.current.find((item) => item.id === friendId)
    const peerId = friend && getPeerId(friend)
    if (!peerId) return
    const incoming = rows.filter((message) => message.conversationId === friendId && message.senderId === peerId && message.deliveryStatus !== 'seen')
    if (!incoming.length) return
    await Promise.all(incoming.map((message) => putRecord('messages', { ...message, deliveryStatus: 'seen' })))
    setMessagesRevision((revision) => revision + 1)

    const connection = connectionsRef.current.get(friendId)
    await Promise.all(incoming.map(async (message) => {
      if (connection?.open) {
        try {
          connection.send({ type: 'seen', messageId: message.id })
          return
        } catch {}
      }
      const receiptId = `seen-${message.id}`
      await putRecord('pending_messages', {
        id: receiptId,
        kind: 'seen_receipt',
        conversationId: friendId,
        receiverId: peerId,
        messageId: message.id,
        createdAt: Date.now(),
        status: 'pending',
      })
      pendingFriendIdsRef.current.add(friendId)
    }))
  }, [])

  async function deleteConversation(friendId) {
    const [messages, pendingMessages] = await Promise.all([
      getAllRecords('messages'),
      getAllRecords('pending_messages'),
    ])
    const conversationMessages = messages.filter((message) => message.conversationId === friendId)
    const attachmentIds = [...new Set(conversationMessages.flatMap((message) => message.attachmentIds || []))]
    await Promise.all([
      ...conversationMessages.map((message) => deleteRecord('messages', message.id)),
      ...attachmentIds.map((id) => deleteRecord('attachments', id)),
      ...pendingMessages.filter((message) => message.conversationId === friendId).map((message) => deleteRecord('pending_messages', message.id)),
      deleteRecord('conversations', friendId),
    ])
    setConversations((current) => current.filter((conversation) => conversation.friendId !== friendId && conversation.id !== friendId))
    pendingFriendIdsRef.current.delete(friendId)
    setMessagesRevision((revision) => revision + 1)
  }

  async function removeFriend(friendId) {
    const friend = friendsRef.current.find((item) => item.id === friendId)
    const peerId = friend && getPeerId(friend)
    if (peerId) {
      const removedPeers = await getRecord('connection_metadata', REMOVED_PEERS_RECORD)
      await putRecord('connection_metadata', {
        id: REMOVED_PEERS_RECORD,
        peerIds: [...new Set([...(removedPeers?.peerIds || []), peerId])],
      })
    }
    connectionsRef.current.get(friendId)?.close()
    connectionsRef.current.delete(friendId)
    pendingFriendIdsRef.current.delete(friendId)
    await deleteConversation(friendId)
    await deleteRecord('friends', friendId)
    setFriends((current) => current.filter((friend) => friend.id !== friendId))
    setConnectionStates((current) => {
      const next = { ...current }
      delete next[friendId]
      return next
    })
  }

  const saveFriend = useCallback(async (friend) => {
    const peerId = getPeerId(friend)
    const existingFriend = peerId && friendsRef.current.find((item) => getPeerId(item) === peerId)
    const record = {
      id: friend.id || existingFriend?.id || crypto.randomUUID(),
      displayName: friend.displayName,
      avatar: friend.avatar || null,
      invitationId: friend.invitationId || null,
      peerId,
      connectionStatus: 'not_connected',
      createdAt: Date.now(),
    }
    await putRecord('friends', record)
    if (peerId) {
      const removedPeers = await getRecord('connection_metadata', REMOVED_PEERS_RECORD)
      await putRecord('connection_metadata', {
        id: REMOVED_PEERS_RECORD,
        peerIds: (removedPeers?.peerIds || []).filter((id) => id !== peerId),
      })
    }
    setFriends((current) => [...current.filter((item) => item.id !== record.id && (!peerId || getPeerId(item) !== peerId)), record])
    return record
  }, [])

  const connectToFriend = useCallback((friend) => {
    const peerId = getPeerId(friend)
    const peer = peerRef.current
    if (!peerId || !peer) return false
    const current = connectionsRef.current.get(friend.id)
    if (current?.open) return true
    if (connectingFriendIdsRef.current.has(friend.id)) return true
    if (!peer.open) {
      pendingConnectionsRef.current.set(friend.id, friend)
      return true
    }

    const connection = peer.connect(peerId, {
      serialization: 'binary',
      reliable: true,
      metadata: { profileId: profileRef.current?.id, name: profileRef.current?.displayName, initiatorId: profileRef.current?.id },
    })
    attachConnectionRef.current?.(connection, friend)
    return true
  }, [])

  useEffect(() => {
    if (peerStatus !== 'online') return undefined

    function retryPendingConnections() {
      const path = window.location.pathname
      for (const friend of friendsRef.current) {
        const chatIsOpen = path === `/chats/${friend.id}`
        if (!pendingFriendIdsRef.current.has(friend.id) && !chatIsOpen) continue
        const connection = connectionsRef.current.get(friend.id)
        if (connection?.open || connectingFriendIdsRef.current.has(friend.id)) continue
        connectToFriend(friend)
      }
    }

    retryPendingConnections()
    const timer = window.setInterval(retryPendingConnections, 5000)
    return () => window.clearInterval(timer)
  }, [connectToFriend, peerStatus])

  async function sendChatMessage(friend, message) {
    const peerId = getPeerId(friend)
    const pendingMessage = { ...message, receiverId: peerId, deliveryStatus: 'pending' }
    const conversation = {
      id: friend.id,
      friendId: friend.id,
      lastMessage: pendingMessage.content || (pendingMessage.fileName ? `Attachment: ${pendingMessage.fileName}` : 'Attachment'),
      lastMessageAt: pendingMessage.timestamp,
      unreadCount: 0,
      createdAt: pendingMessage.timestamp,
    }
    await Promise.all([
      putRecord('messages', pendingMessage),
      putRecord('pending_messages', {
        id: pendingMessage.id,
        conversationId: friend.id,
        receiverId: peerId,
        payload: pendingMessage,
        createdAt: Date.now(),
        retryCount: 0,
        status: 'pending',
      }),
      putRecord('conversations', conversation),
    ])
    pendingFriendIdsRef.current.add(friend.id)
    setConversations((current) => [...current.filter((item) => item.friendId !== friend.id), conversation])

    const connection = connectionsRef.current.get(friend.id)
    if (connection?.open) {
      try {
        await sendMessagePayload(connection, pendingMessage)
        const latestMessage = await getRecord('messages', pendingMessage.id)
        const deliveryStatus = latestMessage?.deliveryStatus === 'seen'
          ? 'seen'
          : latestMessage?.deliveryStatus === 'delivered' ? 'delivered' : 'sent'
        const sentMessage = { ...pendingMessage, deliveryStatus }
        await putRecord('messages', sentMessage)
        setMessagesRevision((revision) => revision + 1)
        return sentMessage
      } catch {}
    }

    setMessagesRevision((revision) => revision + 1)
    return pendingMessage
  }

  return (
    <ChatContext.Provider value={{ friends, conversations, unreadCount: conversations.reduce((total, item) => total + (item.unreadCount || 0), 0), loading, peerStatus, connectionStates, messagesRevision, clearChatData, markConversationRead, deleteConversation, removeFriend, saveFriend, connectToFriend, sendChatMessage }}>
      {children}
    </ChatContext.Provider>
  )
}

export function useChat() {
  return useContext(ChatContext)
}
