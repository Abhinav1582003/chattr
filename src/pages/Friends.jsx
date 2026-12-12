import { useState } from 'react'
import { Copy, Plus, ScanLine, ShieldCheck } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'

export default function Friends() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { friends, saveFriend } = useChat()
  const [tab, setTab] = useState('add')
  const [name, setName] = useState('')
  const [importCode, setImportCode] = useState('')
  const [copied, setCopied] = useState(false)
  const invitation = JSON.stringify({ type: 'chattr-profile-invitation', version: 1, name: profile?.displayName, userId: profile?.id })

  async function copyInvitation() {
    await navigator.clipboard.writeText(invitation)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  async function addByName(event) {
    event.preventDefault()
    if (!name.trim()) return
    await saveFriend({ displayName: name.trim(), invitationId: importCode.trim() || null })
    setName('')
    setImportCode('')
  }

  return (
    <div className="friends-page">
      <header className="page-header"><div><p className="page-kicker">Private connections</p><h1>Friends</h1></div></header>
      <div className="segmented-control">
        <button className={tab === 'add' ? 'active' : ''} onClick={() => setTab('add')}><Plus size={16} /> Add friend</button>
        <button className={tab === 'people' ? 'active' : ''} onClick={() => setTab('people')}>People <span>{friends.length}</span></button>
      </div>

      {tab === 'add' ? (
        <div className="friends-add-grid">
          <section className="friend-panel invitation-panel">
            <div className="panel-heading"><div><p className="eyebrow">Your invitation</p><h2>Share connection setup</h2></div><ShieldCheck size={20} /></div>
            <div className="qr-frame"><QRCodeSVG value={invitation} size={168} marginSize={1} /></div>
            <p className="panel-note">This code identifies the setup, not your chat history. Manual WebRTC signaling will be completed in the connection phase.</p>
            <button className="secondary-button full-button" onClick={copyInvitation}><Copy size={17} /> {copied ? 'Invitation copied' : 'Copy invitation'}</button>
          </section>

          <section className="friend-panel">
            <div className="panel-heading"><div><p className="eyebrow">Import</p><h2>Add a friend locally</h2></div><ScanLine size={20} /></div>
            <form className="compact-form" onSubmit={addByName}>
              <label className="field"><span>Friend name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name for this device" required /></label>
              <label className="field"><span>Invitation code <em>Optional</em></span><textarea value={importCode} onChange={(event) => setImportCode(event.target.value)} placeholder="Paste an invitation or connection code" rows={4} /></label>
              <button className="primary-button full-button" type="submit" disabled={!name.trim()}><Plus size={17} /> Save friend</button>
            </form>
          </section>
        </div>
      ) : (
        <section className="people-list">
          {friends.length === 0 ? <div className="small-empty"><h2>No saved friends</h2><p>Friends you save locally will appear here.</p></div> : friends.map((friend) => (
            <button className="person-row" key={friend.id} onClick={() => navigate(`/chats/${friend.id}`)}>
              <div className="avatar">{friend.avatar ? <img src={friend.avatar} alt="" /> : <span>{friend.displayName.charAt(0).toUpperCase()}</span>}</div>
              <div><strong>{friend.displayName}</strong><span>{friend.invitationId ? 'Invitation saved' : 'Local contact'}</span></div>
              <span className="status-dot neutral" title="Not connected" />
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
