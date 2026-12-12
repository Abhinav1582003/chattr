import { useMemo, useState } from 'react'
import { Search, UserRoundPlus, MessageCircleMore, MoreHorizontal } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'

export default function Dashboard() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { friends, conversations, deleteConversation, removeFriend } = useChat()
  const [query, setQuery] = useState('')
  const [openMenuId, setOpenMenuId] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [today] = useState(() => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))
  const chatFriends = friends.filter((friend) => conversations.some((conversation) => conversation.friendId === friend.id || conversation.id === friend.id))

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return chatFriends
    return chatFriends.filter((friend) => friend.displayName?.toLowerCase().includes(needle))
  }, [chatFriends, query])

  async function confirmAction() {
    if (pendingAction?.type === 'conversation') await deleteConversation(pendingAction.friend.id)
    if (pendingAction?.type === 'friend') await removeFriend(pendingAction.friend.id)
    setPendingAction(null)
  }

  return (
    <div className="dashboard-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">{today}</p>
          <h1>Messages</h1>
        </div>
        <button className="primary-icon-button" onClick={() => navigate('/friends')} aria-label="Add friend" title="Add friend">
          <UserRoundPlus size={19} />
        </button>
      </header>

      <section className="chat-list-panel">
        <div className="search-box">
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search conversations" aria-label="Search conversations" />
        </div>

        {chatFriends.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><MessageCircleMore size={24} /></div>
            <h2>No conversations yet</h2>
            <p>Add a friend with a private invitation, then start a one-to-one chat.</p>
            <button className="secondary-button" onClick={() => navigate('/friends')}><UserRoundPlus size={17} /> Add your first friend</button>
          </div>
        ) : filtered.length === 0 ? <div className="small-empty"><p>No conversations match that search.</p></div> : (
          <div className="chat-list">
            {filtered.map((friend) => {
              const conversation = conversations.find((item) => item.friendId === friend.id)
              return (
                <div className="chat-list-item" key={friend.id}>
                  <button className="chat-list-open" onClick={() => navigate(`/chats/${friend.id}`)}>
                    <div className="avatar">
                      {friend.avatar ? <img src={friend.avatar} alt="" /> : <span>{friend.displayName?.charAt(0)?.toUpperCase()}</span>}
                    </div>
                    <div className="chat-list-copy">
                      <div className="chat-list-name"><strong>{friend.displayName}</strong><time>{conversation?.lastMessageAt ? new Date(conversation.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</time></div>
                      <div className="chat-list-preview">
                        <span>{conversation?.lastMessage || 'Invitation created; not connected yet'}</span>
                        {conversation?.unreadCount > 0 && <b>{conversation.unreadCount}</b>}
                      </div>
                    </div>
                  </button>
                  <div className="chat-list-actions">
                    <button className="icon-button" onClick={() => setOpenMenuId(openMenuId === friend.id ? null : friend.id)} aria-label={`Options for ${friend.displayName}`} aria-expanded={openMenuId === friend.id}><MoreHorizontal size={18} /></button>
                    {openMenuId === friend.id && <div className="chat-menu chat-list-menu">
                      <button onClick={() => { setOpenMenuId(null); setPendingAction({ type: 'conversation', friend }) }}>Delete conversation</button>
                      <button onClick={() => { setOpenMenuId(null); setPendingAction({ type: 'friend', friend }) }}>Remove friend</button>
                    </div>}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <button className="profile-strip" onClick={() => navigate('/profile')}>
        <div className="avatar">
          {profile?.avatar ? <img src={profile.avatar} alt="" /> : <span>{profile?.displayName?.charAt(0)?.toUpperCase()}</span>}
        </div>
        <div><strong>{profile?.displayName}</strong><span>Local device profile</span></div>
        <MoreHorizontal size={18} />
      </button>

      {pendingAction && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setPendingAction(null)}>
        <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="chat-action-title">
          <h2 id="chat-action-title">{pendingAction.type === 'friend' ? `Remove ${pendingAction.friend.displayName}?` : 'Delete conversation?'}</h2>
          <p>{pendingAction.type === 'friend' ? 'This removes the friend and their saved chat history from this device.' : 'This deletes the saved messages but keeps the friend in your list.'}</p>
          <div className="modal-actions"><button className="secondary-button" onClick={() => setPendingAction(null)}>Cancel</button><button className="danger-button" onClick={confirmAction}>{pendingAction.type === 'friend' ? 'Remove friend' : 'Delete chat'}</button></div>
        </section>
      </div>}
    </div>
  )
}
