import { createContext, useContext, useEffect, useState } from 'react'
import { getAllRecords, putRecord, clearStore } from '../services/database/db'

const ChatContext = createContext(null)

export function ChatProvider({ children }) {
  const [friends, setFriends] = useState([])
  const [conversations, setConversations] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([getAllRecords('friends'), getAllRecords('conversations')])
      .then(([friendRows, conversationRows]) => {
        setFriends(friendRows)
        setConversations(conversationRows)
      })
      .finally(() => setLoading(false))
  }, [])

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
      connectionStatus: 'not_connected',
      createdAt: Date.now(),
    }
    await putRecord('friends', record)
    setFriends((current) => [...current.filter((item) => item.id !== record.id), record])
    return record
  }

  return (
    <ChatContext.Provider value={{ friends, conversations, loading, clearChatData, saveFriend }}>
      {children}
    </ChatContext.Provider>
  )
}

export function useChat() {
  return useContext(ChatContext)
}
