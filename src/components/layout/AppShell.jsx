import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { MessageCircle, UserRoundPlus, UserRound, Settings } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { APP_CONFIG } from '../../constants/config'

export default function AppShell() {
  const { profile } = useAuth()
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
              <Icon size={20} strokeWidth={1.8} />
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
            <Icon size={20} strokeWidth={1.8} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
