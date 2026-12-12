import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Paperclip, Smile, Send, MoreHorizontal, Copy, Trash2, Check, CheckCheck, Clock3, FileText, X } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useChat } from '../context/ChatContext'
import { useAuth } from '../context/AuthContext'
import { getAllRecords, getRecord, putRecord, deleteRecord } from '../services/database/db'
import { APP_CONFIG } from '../constants/config'

export default function Chat() {
  const { friendId } = useParams()
  const navigate = useNavigate()
  const { friends, peerStatus, connectionStates, connectToFriend, sendChatMessage, messagesRevision, markConversationRead } = useChat()
  const { profile } = useAuth()
  const friend = friends.find((item) => item.id === friendId)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const listRef = useRef(null)
  const fileInputRef = useRef(null)
  const draftRef = useRef(null)

  useEffect(() => {
    let active = true
    const objectUrls = []
    async function loadMessages() {
      const rows = await getAllRecords('messages')
      const conversationMessages = rows.filter((message) => message.conversationId === friendId).sort((a, b) => a.timestamp - b.timestamp)
      const withAttachments = await Promise.all(conversationMessages.map(async (message) => {
        const attachments = await Promise.all((message.attachmentIds || []).map(async (id) => {
          const record = await getRecord('attachments', id)
          if (!record?.blob) return null
          const url = URL.createObjectURL(record.blob)
          objectUrls.push(url)
          return { ...record, url }
        }))
        return { ...message, attachments: attachments.filter(Boolean) }
      }))
      if (active) setMessages(withAttachments)
    }
    loadMessages().catch(() => {})
    markConversationRead(friendId)
    return () => {
      active = false
      objectUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [friend?.id, friendId, markConversationRead, messagesRevision])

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

  function selectFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      setFileError('Choose an image or PDF file.')
      return
    }
    if (file.size > APP_CONFIG.maxAttachmentSize) {
      setFileError(`File must be smaller than ${Math.round(APP_CONFIG.maxAttachmentSize / 1024 / 1024)} MB.`)
      return
    }
    setFileError('')
    setSelectedFile({ id: crypto.randomUUID(), file })
  }

  async function sendMessage() {
    const content = draft.trim()
    if (!content && !selectedFile) return
    const attachment = selectedFile
    if (attachment) {
      try {
        await putRecord('attachments', {
          id: attachment.id,
          fileName: attachment.file.name,
          mimeType: attachment.file.type,
          size: attachment.file.size,
          blob: attachment.file,
          createdAt: Date.now(),
        })
      } catch {
        setFileError('Could not save this file on your device.')
        return
      }
    }
    const message = {
      id: crypto.randomUUID(),
      conversationId: friendId,
      senderId: profile.id,
      receiverId: friend.peerId || friendId,
      content,
      messageType: attachment ? 'attachment' : 'text',
      fileName: attachment?.file.name || null,
      fileType: attachment?.file.type || null,
      fileSize: attachment?.file.size || 0,
      timestamp: Date.now(),
      deliveryStatus: 'pending',
      replyTo: null,
      attachmentIds: attachment ? [attachment.id] : [],
    }
    setMessages((current) => [...current, message])
    setDraft('')
    setSelectedFile(null)
    if (draftRef.current) draftRef.current.style.height = '44px'
    try {
      const savedMessage = await sendChatMessage(friend, message)
      setMessages((current) => current.map((item) => item.id === savedMessage.id ? savedMessage : item))
    } catch {}
  }

  async function copyMessage(content) {
    await navigator.clipboard.writeText(content)
  }

  async function deleteLocalMessage(id) {
    const message = messages.find((item) => item.id === id)
    await Promise.all([
      deleteRecord('messages', id),
      deleteRecord('pending_messages', id),
      ...(message?.attachmentIds || []).map((attachmentId) => deleteRecord('attachments', attachmentId)),
    ])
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
              {message.attachments?.map((attachment) => attachment.mimeType.startsWith('image/') ? (
                <a className="message-attachment-image-link" href={attachment.url} target="_blank" rel="noreferrer" key={attachment.id}>
                  <img className="message-attachment-image" src={attachment.url} alt={attachment.fileName} loading="lazy" />
                </a>
              ) : (
                <a className="message-attachment-file" href={attachment.url} download={attachment.fileName} target="_blank" rel="noreferrer" key={attachment.id}>
                  <FileText size={20} /><span>{attachment.fileName}<small>{(attachment.size / 1024 / 1024).toFixed(1)} MB · PDF</small></span>
                </a>
              ))}
              {message.content && <p>{message.content}</p>}
              <div className="message-meta">
                <time>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                {message.senderId === profile.id && (message.deliveryStatus === 'pending'
                  ? <Clock3 size={12} title="Pending" />
                  : message.deliveryStatus === 'seen'
                    ? <CheckCheck size={13} title="Seen" />
                    : <Check size={13} title="Delivered" />)}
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
        {selectedFile && <div className="attachment-draft"><FileText size={17} /><span>{selectedFile.file.name}<small>{(selectedFile.file.size / 1024 / 1024).toFixed(1)} MB</small></span><button className="icon-button" onClick={() => setSelectedFile(null)} aria-label="Remove attachment"><X size={15} /></button></div>}
        {fileError && <p className="composer-error" role="alert">{fileError}</p>}
        <div className="composer-controls">
          <input ref={fileInputRef} className="file-input-hidden" type="file" accept="image/*,application/pdf" onChange={selectFile} />
          <button className="icon-button" aria-label="Attach image or PDF" title="Attach image or PDF" onClick={() => fileInputRef.current?.click()}><Paperclip size={19} /></button>
          <textarea ref={draftRef} value={draft} onChange={(event) => {
            setDraft(event.target.value)
            event.target.style.height = '44px'
            event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`
          }} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            sendMessage()
          }
          }} rows={1} placeholder="Message" aria-label="Message" />
          <button className="icon-button emoji-button" aria-label="Emoji" title="Emoji picker will be available in a later phase" disabled><Smile size={19} /></button>
          <button className="send-button" onClick={sendMessage} disabled={!draft.trim() && !selectedFile} aria-label="Send message"><Send size={18} /></button>
        </div>
      </footer>
    </div>
  )
}
