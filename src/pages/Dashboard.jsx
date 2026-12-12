import { useMemo, useState } from 'react'
import { Search, UserRoundPlus, MessageCircleMore, MoreHorizontal } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'

export default function Dashboard() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { friends, conversations } = useChat()
  const [query, setQuery] = useState('')
  const [today] = useState(() => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return friends
    return friends.filter((friend) => friend.displayName?.toLowerCase().includes(needle))
  }, [friends, query])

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

        {friends.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><MessageCircleMore size={24} /></div>
            <h2>No conversations yet</h2>
            <p>Add a friend with a private invitation, then start a one-to-one chat.</p>
            <button className="secondary-button" onClick={() => navigate('/friends')}><UserRoundPlus size={17} /> Add your first friend</button>
          </div>
        ) : (
          <div className="chat-list">
            {filtered.map((friend) => {
              const conversation = conversations.find((item) => item.friendId === friend.id)
              return (
                <button className="chat-list-item" key={friend.id} onClick={() => navigate(`/chats/${friend.id}`)}>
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
    </div>
  )
}
