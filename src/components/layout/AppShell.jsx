import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { MessageCircle, UserRoundPlus, UserRound, Settings } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { APP_CONFIG } from '../../constants/config'

export default function AppShell() {
  const { profile } = useAuth()
  const { unreadCount } = useChat()
  const navigate = useNavigate()
  const navItems = [
    { to: '/chats', label: 'Chats', icon: MessageCircle },
    { to: '/friends', label: 'Friends', icon: UserRoundPlus },
    { to: '/profile', label: 'Profile', icon: UserRound },
    { to: '/settings', label: 'Settings', icon: Settings },
  ]

  return (
    <div className="app-shell">
      <aside className="rail" aria-label="Primary navigation">
        <button className="brand-mark" onClick={() => navigate('/chats')} aria-label={`${APP_CONFIG.name} home`}>
          C
        </button>
        <nav className="rail-nav">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className="rail-link" aria-label={label} title={label}>
              <span className="nav-icon-wrap"><Icon size={20} strokeWidth={1.8} />{label === 'Chats' && unreadCount > 0 && <span className="nav-unread-dot" aria-label={`${unreadCount} unread messages`} />}</span>
            </NavLink>
          ))}
        </nav>
        <button className="avatar rail-avatar" onClick={() => navigate('/profile')} aria-label="Open profile">
          {profile?.avatar ? <img src={profile.avatar} alt="" /> : <span>{profile?.displayName?.charAt(0)?.toUpperCase()}</span>}
        </button>
      </aside>
      <main className="app-main"><Outlet /></main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className="mobile-nav-link">
            <span className="nav-icon-wrap"><Icon size={20} strokeWidth={1.8} />{label === 'Chats' && unreadCount > 0 && <span className="nav-unread-dot" aria-label={`${unreadCount} unread messages`} />}</span>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
