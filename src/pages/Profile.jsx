import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Edit3, ShieldCheck, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { APP_CONFIG } from '../constants/config'

export default function Profile() {
  const navigate = useNavigate()
  const { profile, updateProfile, logout } = useAuth()
  const [editing, setEditing] = useState(false)
  const [displayName, setDisplayName] = useState(profile?.displayName || '')
  const [bio, setBio] = useState(profile?.bio || '')
  const [confirmLogout, setConfirmLogout] = useState(false)

  async function save(event) {
    event.preventDefault()
    await updateProfile({ displayName: displayName.trim(), bio: bio.trim() })
    setEditing(false)
  }

  return (
    <div className="settings-page profile-page">
      <header className="page-header"><div><p className="page-kicker">Device profile</p><h1>Profile</h1></div></header>
      <section className="profile-card">
        <div className="profile-identity">
          <div className="avatar profile-avatar">{profile?.avatar ? <img src={profile.avatar} alt="" /> : <span>{profile?.displayName?.charAt(0)?.toUpperCase()}</span>}</div>
          {editing ? (
            <form className="profile-edit-form" onSubmit={save}>
              <label className="field"><span>Display name</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required /></label>
              <label className="field"><span>Bio</span><textarea value={bio} onChange={(event) => setBio(event.target.value)} rows={3} /></label>
              <div className="inline-actions"><button className="secondary-button" type="button" onClick={() => setEditing(false)}>Cancel</button><button className="primary-button" type="submit">Save</button></div>
            </form>
          ) : (
            <div className="profile-name"><h2>{profile?.displayName}</h2><p>{profile?.bio || 'No bio yet'}</p><button className="secondary-button" onClick={() => setEditing(true)}><Edit3 size={16} /> Edit profile</button></div>
          )}
        </div>
        <div className="profile-details">
          <div><span>Local identity</span><code>{profile?.id}</code></div>
          <div><span>App version</span><strong>{APP_CONFIG.version}</strong></div>
        </div>
      </section>
      <section className="info-band"><ShieldCheck size={20} /><div><strong>Local-first privacy</strong><p>Your profile and conversations are stored in this browser. Clearing browser data removes local access unless you have a backup.</p></div></section>
      <button className="settings-row profile-logout" onClick={() => setConfirmLogout(true)}><span className="settings-icon"><LogOut size={18} /></span><div><strong>Logout</strong><p>End this session and keep local data</p></div></button>
      {confirmLogout && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setConfirmLogout(false)}>
        <section className="confirm-modal" role="dialog" aria-modal="true"><h2>Logout from Chattr?</h2><p>Your profile and chat history will stay in this browser.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setConfirmLogout(false)}>Cancel</button><button className="primary-button" onClick={() => { logout(); navigate('/login', { replace: true }) }}>Logout</button></div></section>
      </div>}
    </div>
  )
}
