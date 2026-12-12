import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { Peer } from 'peerjs'
import { deleteRecord, getAllRecords, getRecord, putRecord, clearStore } from '../services/database/db'
import { useAuth } from './AuthContext'

const ChatContext = createContext(null)
const REMOVED_PEERS_RECORD = 'removed_peers'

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
  const connectingFriendIdsRef = useRef(new Set())
  const pendingConnectionsRef = useRef(new Map())
  const pendingFlushRef = useRef(new Set())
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
    Promise.all([getAllRecords('friends'), getAllRecords('conversations')])
      .then(([friendRows, conversationRows]) => {
        if (!active) return
        setFriends(friendRows)
        setConversations(conversationRows)
        setConnectionStates({})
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
    peerRef.current = peer

    async function flushPendingMessages(connection, friend) {
      if (pendingFlushRef.current.has(friend.id)) return
      pendingFlushRef.current.add(friend.id)
      try {
        const pending = (await getAllRecords('pending_messages'))
          .filter((entry) => entry.conversationId === friend.id)
        await Promise.all(pending.map((item) => Promise.all([
          putRecord('pending_messages', { ...item, status: 'sent' }),
          putRecord('messages', { ...item.payload, deliveryStatus: 'sent' }),
        ])))

        for (let index = 0; index < pending.length; index += 1) {
          if (!connection.open) break
          try {
            connection.send({ type: 'message', message: pending[index].payload })
          } catch {
            await Promise.all(pending.slice(index).map((item) => Promise.all([
              putRecord('pending_messages', { ...item, status: 'pending' }),
              putRecord('messages', { ...item.payload, deliveryStatus: 'pending' }),
            ])))
            break
          }
        }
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

      let openHandled = false
      const handleOpen = () => {
        if (openHandled) return
        openHandled = true
        connectingFriendIds.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'connected' }))
        flushPendingMessages(connection, friend)
      }
      connection.on('open', handleOpen)

      connection.on('data', async (data) => {
        try {
          if (data?.type === 'message' && typeof data.message?.content === 'string' && data.message.content.length <= 50000) {
            const incoming = {
              ...data.message,
              conversationId: friend.id,
              senderId: connection.peer,
              receiverId: profileRef.current?.id,
              deliveryStatus: 'delivered',
            }
            await putRecord('messages', incoming)
            const conversation = {
              id: friend.id,
              friendId: friend.id,
              lastMessage: incoming.content,
              lastMessageAt: incoming.timestamp || Date.now(),
              unreadCount: 0,
              createdAt: incoming.timestamp || Date.now(),
            }
            await putRecord('conversations', conversation)
            setConversations((current) => [...current.filter((item) => item.friendId !== friend.id), conversation])
            connection.send({ type: 'ack', messageId: incoming.id })
            setMessagesRevision((revision) => revision + 1)
          } else if (data?.type === 'ack' && typeof data.messageId === 'string') {
            const message = await getRecord('messages', data.messageId)
            if (message) await putRecord('messages', { ...message, deliveryStatus: 'delivered' })
            await deleteRecord('pending_messages', data.messageId).catch(() => {})
            setMessagesRevision((revision) => revision + 1)
          }
        } catch {}
      })

      connection.on('close', () => {
        if (connectionsRef.current.get(friend.id) !== connection) return
        connectionsRef.current.delete(friend.id)
        connectingFriendIds.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
      })
      connection.on('error', () => {
        if (connectionsRef.current.get(friend.id) !== connection) return
        connectingFriendIds.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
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
    peer.on('error', () => setPeerStatusState({ profileId: profile.id, status: 'offline' }))

    return () => {
      activeConnections.clear()
      pendingConnections.clear()
      connectingFriendIds.clear()
      peer.destroy()
    }
  }, [profile?.id])

  async function clearChatData() {
    await Promise.all(['conversations', 'messages', 'attachments', 'pending_messages'].map(clearStore))
    setConversations([])
    setMessagesRevision((revision) => revision + 1)
  }

  async function deleteConversation(friendId) {
    const [messages, pendingMessages] = await Promise.all([
      getAllRecords('messages'),
      getAllRecords('pending_messages'),
    ])
    await Promise.all([
      ...messages.filter((message) => message.conversationId === friendId).map((message) => deleteRecord('messages', message.id)),
      ...pendingMessages.filter((message) => message.conversationId === friendId).map((message) => deleteRecord('pending_messages', message.id)),
      deleteRecord('conversations', friendId),
    ])
    setConversations((current) => current.filter((conversation) => conversation.friendId !== friendId && conversation.id !== friendId))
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
      reliable: true,
      metadata: { profileId: profileRef.current?.id, name: profileRef.current?.displayName, initiatorId: profileRef.current?.id },
    })
    attachConnectionRef.current?.(connection, friend)
    return true
  }, [])

  async function sendChatMessage(friend, message) {
    const peerId = getPeerId(friend)
    const pendingMessage = { ...message, receiverId: peerId, deliveryStatus: 'pending' }
    const conversation = {
      id: friend.id,
      friendId: friend.id,
      lastMessage: pendingMessage.content,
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
    setConversations((current) => [...current.filter((item) => item.friendId !== friend.id), conversation])

    const connection = connectionsRef.current.get(friend.id)
    if (connection?.open) {
      try {
        connection.send({ type: 'message', message: pendingMessage })
        const latestMessage = await getRecord('messages', pendingMessage.id)
        const sentMessage = { ...pendingMessage, deliveryStatus: latestMessage?.deliveryStatus === 'delivered' ? 'delivered' : 'sent' }
        await putRecord('messages', sentMessage)
        setMessagesRevision((revision) => revision + 1)
        return sentMessage
      } catch {}
    }

    setMessagesRevision((revision) => revision + 1)
    return pendingMessage
  }

  return (
    <ChatContext.Provider value={{ friends, conversations, loading, peerStatus, connectionStates, messagesRevision, clearChatData, deleteConversation, removeFriend, saveFriend, connectToFriend, sendChatMessage }}>
      {children}
    </ChatContext.Provider>
  )
}

export function useChat() {
  return useContext(ChatContext)
}
