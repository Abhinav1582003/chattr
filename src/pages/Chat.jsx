import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Paperclip, Smile, Send, MoreHorizontal, Copy, Trash2, CheckCheck, Clock3 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useChat } from '../context/ChatContext'
import { useAuth } from '../context/AuthContext'
import { getAllRecords, deleteRecord } from '../services/database/db'

export default function Chat() {
  const { friendId } = useParams()
  const navigate = useNavigate()
  const { friends, peerStatus, connectionStates, connectToFriend, sendChatMessage, messagesRevision } = useChat()
  const { profile } = useAuth()
  const friend = friends.find((item) => item.id === friendId)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const listRef = useRef(null)

  useEffect(() => {
    getAllRecords('messages').then((rows) => {
      setMessages(rows.filter((message) => message.conversationId === friendId).sort((a, b) => a.timestamp - b.timestamp))
    }).catch(() => {})
  }, [friendId, messagesRevision])

  useEffect(() => {
    const viewport = window.visualViewport
    const updateVisibleHeight = () => {
      const height = viewport?.height || window.innerHeight
      document.documentElement.style.setProperty('--visible-viewport-height', `${height}px`)
    }
    updateVisibleHeight()
    viewport?.addEventListener('resize', updateVisibleHeight)
    viewport?.addEventListener('scroll', updateVisibleHeight)
    window.addEventListener('resize', updateVisibleHeight)
    return () => {
      viewport?.removeEventListener('resize', updateVisibleHeight)
      viewport?.removeEventListener('scroll', updateVisibleHeight)
      window.removeEventListener('resize', updateVisibleHeight)
      document.documentElement.style.removeProperty('--visible-viewport-height')
    }
  }, [])

  useEffect(() => {
    if (friend && peerStatus === 'online') connectToFriend(friend)
  }, [friend, peerStatus, connectToFriend])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  async function sendMessage() {
    if (!draft.trim()) return
    const message = {
      id: crypto.randomUUID(),
      conversationId: friendId,
      senderId: profile.id,
      receiverId: friend.peerId || friendId,
      content: draft.trim(),
      messageType: 'text',
      timestamp: Date.now(),
      deliveryStatus: 'pending',
      replyTo: null,
      attachmentIds: [],
    }
    setMessages((current) => [...current, message])
    setDraft('')
    try {
      const savedMessage = await sendChatMessage(friend, message)
      setMessages((current) => current.map((item) => item.id === savedMessage.id ? savedMessage : item))
    } catch {}
  }

  async function copyMessage(content) {
    await navigator.clipboard.writeText(content)
  }

  async function deleteLocalMessage(id) {
    await deleteRecord('messages', id)
    setMessages((current) => current.filter((message) => message.id !== id))
  }

  if (!friend) return <div className="not-found"><h1>Conversation unavailable</h1><button className="secondary-button" onClick={() => navigate('/chats')}>Back to chats</button></div>

  return (
    <div className="chat-page">
      <header className="chat-header">
        <button className="icon-button mobile-back" onClick={() => navigate('/chats')} aria-label="Back to chats"><ArrowLeft size={19} /></button>
        <div className="avatar">
          {friend.avatar ? <img src={friend.avatar} alt="" /> : <span>{friend.displayName.charAt(0).toUpperCase()}</span>}
        </div>
        <div className="chat-header-copy"><strong>{friend.displayName}</strong><span>{connectionStates[friend.id] === 'connected' ? 'Connected' : connectionStates[friend.id] === 'connecting' ? 'Connecting…' : peerStatus === 'offline' ? 'Connection service unavailable' : friend.peerId ? 'Not connected' : 'Invitation needed'}</span></div>
        {friend.peerId && connectionStates[friend.id] !== 'connected' && <button className="secondary-button connect-button" onClick={() => connectToFriend(friend)}>Connect</button>}
        <button className="icon-button chat-more" onClick={() => setMenuOpen((open) => !open)} aria-label="Conversation options"><MoreHorizontal size={19} /></button>
        {menuOpen && <div className="chat-menu"><button onClick={() => navigate('/friends')}>Connection details</button></div>}
      </header>

      <section className="message-area" ref={listRef}>
        {messages.length === 0 ? (
          <div className="conversation-empty">
            <div className="avatar avatar-large">
              {friend.avatar ? <img src={friend.avatar} alt="" /> : <span>{friend.displayName.charAt(0).toUpperCase()}</span>}
            </div>
            <h2>{friend.displayName}</h2>
            <p>{friend.peerId ? 'Connect with your friend to exchange messages. Messages sent while offline stay queued on this device.' : 'Add this friend using their Chattr invitation to enable messaging.'}</p>
          </div>
        ) : messages.map((message) => (
          <article className={`message-row ${message.senderId === profile.id ? 'sent' : 'received'}`} key={message.id}>
            <div className="message-bubble">
              <p>{message.content}</p>
              <div className="message-meta">
                <time>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                {message.senderId === profile.id && (message.deliveryStatus === 'pending' ? <Clock3 size={12} /> : <CheckCheck size={12} />)}
              </div>
            </div>
            <div className="message-actions">
              <button onClick={() => copyMessage(message.content)} aria-label="Copy message"><Copy size={14} /></button>
              <button onClick={() => deleteLocalMessage(message.id)} aria-label="Delete message locally"><Trash2 size={14} /></button>
            </div>
          </article>
        ))}
      </section>

      <footer className="composer">
        <button className="icon-button" aria-label="Add attachment" title="Attachments will be available in a later phase" disabled><Paperclip size={19} /></button>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            sendMessage()
          }
        }} rows={1} placeholder="Message" aria-label="Message" />
        <button className="icon-button emoji-button" aria-label="Emoji" title="Emoji picker will be available in a later phase" disabled><Smile size={19} /></button>
        <button className="send-button" onClick={sendMessage} disabled={!draft.trim()} aria-label="Send message"><Send size={18} /></button>
      </footer>
    </div>
  )
}
