import { useEffect, useRef, useState } from 'react'
import { Copy, Plus, ScanLine, ShieldCheck, Trash2, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { BrowserQRCodeReader } from '@zxing/browser'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'

export default function Friends() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { friends, connectionStates, connectToFriend, saveFriend, removeFriend } = useChat()
  const [tab, setTab] = useState('add')
  const [name, setName] = useState('')
  const [importCode, setImportCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scanError, setScanError] = useState('')
  const [formError, setFormError] = useState('')
  const [friendToRemove, setFriendToRemove] = useState(null)
  const videoRef = useRef(null)
  const invitation = JSON.stringify({ type: 'chattr-profile-invitation', version: 1, name: profile?.displayName, userId: profile?.id, peerId: profile?.id })

  useEffect(() => {
    if (!scannerOpen) return undefined
    let active = true
    let handled = false
    let controls
    const reader = new BrowserQRCodeReader()

    reader.decodeFromVideoDevice(undefined, videoRef.current, async (result) => {
      if (!result || !active || handled) return
      const code = result.getText()
      let invitationData
      try {
        invitationData = JSON.parse(code)
        if (invitationData.type !== 'chattr-profile-invitation' || !invitationData.userId || typeof invitationData.name !== 'string' || !invitationData.name.trim()) throw new Error()
      } catch {
        handled = true
        setScanError('This QR code is not a valid Chattr invitation.')
        return
      }
      if (invitationData.userId === profile?.id) {
        handled = true
        setScanError('You cannot add your own invitation.')
        return
      }

      handled = true
      try {
        const savedFriend = await saveFriend({
          displayName: invitationData.name.trim(),
          invitationId: code,
          peerId: invitationData.peerId || invitationData.userId,
        })
        connectToFriend(savedFriend)
        setScannerOpen(false)
        setScanError('')
        navigate(`/chats/${savedFriend.id}`)
      } catch {
        setScanError('Could not save this friend. Please try again.')
      }
    }).then((scannerControls) => {
      controls = scannerControls
      if (!active) controls.stop()
    }).catch(() => {
      if (active) setScanError('Camera could not be opened. Allow camera access and use HTTPS or localhost.')
    })

    return () => {
      active = false
      controls?.stop()
    }
  }, [connectToFriend, navigate, profile?.id, saveFriend, scannerOpen])

  async function copyInvitation() {
    await navigator.clipboard.writeText(invitation)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  async function addByName(event) {
    event.preventDefault()
    setFormError('')
    let decodedInvitation = null
    if (importCode.trim()) {
      try {
        decodedInvitation = JSON.parse(importCode.trim())
        if (decodedInvitation.type !== 'chattr-profile-invitation' || !decodedInvitation.userId) throw new Error()
      } catch {
        setFormError('That code is not a valid Chattr invitation.')
        return
      }
    }
    const displayName = decodedInvitation?.name?.trim() || name.trim()
    if (!displayName) return
    const peerId = decodedInvitation?.peerId || decodedInvitation?.userId || null
    if (peerId === profile?.id) {
      setFormError('You cannot add your own invitation.')
      return
    }
    const savedFriend = await saveFriend({ displayName, invitationId: importCode.trim() || null, peerId })
    if (peerId) connectToFriend(savedFriend)
    setName('')
    setImportCode('')
    navigate(`/chats/${savedFriend.id}`)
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
            <p className="panel-note">Share this code with your friend so they can add you and start a private peer connection.</p>
            <button className="secondary-button full-button" onClick={copyInvitation}><Copy size={17} /> {copied ? 'Invitation copied' : 'Copy invitation'}</button>
          </section>

          <section className="friend-panel">
            <div className="panel-heading"><div><p className="eyebrow">Import</p><h2>Connect with a friend</h2></div><ScanLine size={20} /></div>
            <form className="compact-form" onSubmit={addByName}>
              <button className="secondary-button full-button" type="button" onClick={() => { setScanError(''); setScannerOpen(true) }}><ScanLine size={17} /> Scan friend QR</button>
              <label className="field"><span>Friend name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Filled from invitation" /></label>
              <label className="field"><span>Invitation code</span><textarea value={importCode} onChange={(event) => setImportCode(event.target.value)} placeholder="Scan or paste your friend's invitation" rows={4} /></label>
              {formError && <div className="form-error" role="alert">{formError}</div>}
              <button className="primary-button full-button" type="submit" disabled={!name.trim() && !importCode.trim()}><Plus size={17} /> Add friend</button>
            </form>
          </section>
        </div>
      ) : (
        <section className="people-list">
          {friends.length === 0 ? <div className="small-empty"><h2>No saved friends</h2><p>Friends you save locally will appear here.</p></div> : friends.map((friend) => (
            <div className="person-row" key={friend.id}>
              <button className="person-open" onClick={() => navigate(`/chats/${friend.id}`)}>
                <div className="avatar">{friend.avatar ? <img src={friend.avatar} alt="" /> : <span>{friend.displayName.charAt(0).toUpperCase()}</span>}</div>
                <div><strong>{friend.displayName}</strong><span>{connectionStates[friend.id] === 'connected' ? 'Connected' : connectionStates[friend.id] === 'connecting' ? 'Connecting' : friend.peerId ? 'Not connected' : 'Invitation needed'}</span></div>
                <span className={`status-dot ${connectionStates[friend.id] === 'connected' ? 'online' : 'neutral'}`} title={connectionStates[friend.id] === 'connected' ? 'Connected' : 'Not connected'} />
              </button>
              <button className="icon-button friend-remove" onClick={() => setFriendToRemove(friend)} aria-label={`Remove ${friend.displayName}`} title="Remove friend"><Trash2 size={17} /></button>
            </div>
          ))}
        </section>
      )}

      {friendToRemove && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setFriendToRemove(null)}>
        <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="remove-friend-title">
          <h2 id="remove-friend-title">Remove {friendToRemove.displayName}?</h2>
          <p>This also deletes the saved conversation and pending messages from this device.</p>
          <div className="modal-actions"><button className="secondary-button" onClick={() => setFriendToRemove(null)}>Cancel</button><button className="danger-button" onClick={async () => { await removeFriend(friendToRemove.id); setFriendToRemove(null) }}>Remove friend</button></div>
        </section>
      </div>}

      {scannerOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setScannerOpen(false)}>
        <section className="confirm-modal scanner-dialog" role="dialog" aria-modal="true" aria-labelledby="scanner-title">
          <div className="scanner-heading"><h2 id="scanner-title">Scan friend QR</h2><button className="icon-button" type="button" onClick={() => setScannerOpen(false)} aria-label="Close scanner"><X size={17} /></button></div>
          <video ref={videoRef} className="scanner-video" muted playsInline />
          {scanError ? <p className="form-error" role="alert">{scanError}</p> : <p className="panel-note">Point the camera at your friend's Chattr invitation.</p>}
        </section>
      </div>}
    </div>
  )
}
