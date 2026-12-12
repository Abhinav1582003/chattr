import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { Peer } from 'peerjs'
import { deleteRecord, getAllRecords, getRecord, putRecord, clearStore } from '../services/database/db'
import { useAuth } from './AuthContext'

const ChatContext = createContext(null)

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
    Promise.all([getAllRecords('friends'), getAllRecords('conversations')])
      .then(([friendRows, conversationRows]) => {
        setFriends(friendRows)
        setConversations(conversationRows)
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!profile?.id) return undefined

    const peer = new Peer(profile.id, { host: '0.peerjs.com', port: 443, path: '/', secure: true })
    const activeConnections = connectionsRef.current
    peerRef.current = peer

    function attachConnection(connection, friend) {
      connectionsRef.current.set(friend.id, connection)
      setConnectionStates((current) => ({ ...current, [friend.id]: 'connecting' }))

      connection.on('open', async () => {
        setConnectionStates((current) => ({ ...current, [friend.id]: 'connected' }))
        try {
          const pending = await getAllRecords('pending_messages')
          for (const item of pending.filter((entry) => entry.conversationId === friend.id)) {
            connection.send({ type: 'message', message: item.payload })
            await deleteRecord('pending_messages', item.id)
            await putRecord('messages', { ...item.payload, deliveryStatus: 'sent' })
          }
          setMessagesRevision((revision) => revision + 1)
        } catch {
          setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
        }
      })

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
            await putRecord('conversations', {
              id: friend.id,
              friendId: friend.id,
              lastMessage: incoming.content,
              lastMessageAt: incoming.timestamp || Date.now(),
              unreadCount: 0,
              createdAt: incoming.timestamp || Date.now(),
            })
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
        if (connectionsRef.current.get(friend.id) === connection) connectionsRef.current.delete(friend.id)
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
      })
      connection.on('error', () => {
        setConnectionStates((current) => ({ ...current, [friend.id]: 'disconnected' }))
      })
    }

    attachConnectionRef.current = attachConnection
    peer.on('open', () => setPeerStatusState({ profileId: profile.id, status: 'online' }))
    peer.on('connection', async (connection) => {
      let friend = friendsRef.current.find((item) => getPeerId(item) === connection.peer)
      const metadata = connection.metadata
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
        await putRecord('friends', friend)
        friendsRef.current = [...friendsRef.current, friend]
        setFriends((current) => [...current.filter((item) => getPeerId(item) !== connection.peer), friend])
      }
      if (friend) attachConnection(connection, friend)
      else connection.close()
    })
    peer.on('disconnected', () => setPeerStatusState({ profileId: profile.id, status: 'disconnected' }))
    peer.on('error', () => setPeerStatusState({ profileId: profile.id, status: 'offline' }))

    return () => {
      activeConnections.clear()
      peer.destroy()
    }
  }, [profile?.id])

  async function clearChatData() {
    await Promise.all(['conversations', 'messages', 'attachments', 'pending_messages'].map(clearStore))
    setConversations([])
  }

  async function saveFriend(friend) {
    const record = {
      id: friend.id || crypto.randomUUID(),
      displayName: friend.displayName,
      avatar: friend.avatar || null,
      invitationId: friend.invitationId || null,
      peerId: friend.peerId || null,
      connectionStatus: 'not_connected',
      createdAt: Date.now(),
    }
    await putRecord('friends', record)
    setFriends((current) => [...current.filter((item) => item.id !== record.id), record])
    return record
  }

  const connectToFriend = useCallback((friend) => {
    const peerId = getPeerId(friend)
    const peer = peerRef.current
    if (!peerId || !peer?.open) return false
    const current = connectionsRef.current.get(friend.id)
    if (current?.open) return true

    setConnectionStates((state) => ({ ...state, [friend.id]: 'connecting' }))
    const connection = peer.connect(peerId, {
      reliable: true,
      metadata: { profileId: profileRef.current?.id, name: profileRef.current?.displayName },
    })
    attachConnectionRef.current?.(connection, friend)
    return true
  }, [])

  async function sendChatMessage(friend, message) {
    const peerId = getPeerId(friend)
    const pendingMessage = { ...message, receiverId: peerId, deliveryStatus: 'pending' }
    await putRecord('messages', pendingMessage)
    await putRecord('pending_messages', {
      id: pendingMessage.id,
      conversationId: friend.id,
      receiverId: peerId,
      payload: pendingMessage,
      createdAt: Date.now(),
      retryCount: 0,
      status: 'pending',
    })
    await putRecord('conversations', {
      id: friend.id,
      friendId: friend.id,
      lastMessage: pendingMessage.content,
      lastMessageAt: pendingMessage.timestamp,
      unreadCount: 0,
      createdAt: pendingMessage.timestamp,
    })

    const connection = connectionsRef.current.get(friend.id)
    if (connection?.open) {
      try {
        connection.send({ type: 'message', message: pendingMessage })
        await deleteRecord('pending_messages', pendingMessage.id)
        const sentMessage = { ...pendingMessage, deliveryStatus: 'sent' }
        await putRecord('messages', sentMessage)
        setMessagesRevision((revision) => revision + 1)
        return sentMessage
      } catch {}
    }

    setMessagesRevision((revision) => revision + 1)
    return pendingMessage
  }

  return (
    <ChatContext.Provider value={{ friends, conversations, loading, peerStatus, connectionStates, messagesRevision, clearChatData, saveFriend, connectToFriend, sendChatMessage }}>
      {children}
    </ChatContext.Provider>
  )
}

export function useChat() {
  return useContext(ChatContext)
}
