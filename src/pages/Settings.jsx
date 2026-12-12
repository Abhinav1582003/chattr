import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Upload, Trash2, RotateCcw, Shield, Database, Cable, LockKeyhole, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import { getAllRecords, putRecord } from '../services/database/db'

export default function Settings() {
  const navigate = useNavigate()
  const { profile, deleteProfile, lockApp, logout } = useAuth()
  const { clearChatData, peerStatus } = useChat()
  const fileRef = useRef(null)
  const [confirm, setConfirm] = useState(null)
  const [storage, setStorage] = useState({ conversations: 0, messages: 0, bytes: 0 })

  useEffect(() => {
    Promise.all([getAllRecords('conversations'), getAllRecords('messages'), getAllRecords('attachments')]).then(([conversations, messages, attachments]) => {
      const bytes = attachments.reduce((total, item) => total + (item.blob?.size || item.size || 0), 0)
      setStorage({ conversations: conversations.length, messages: messages.length, bytes })
    }).catch(() => {})
    navigator.storage?.persist?.()
  }, [])

  async function exportBackup() {
    const storeNames = ['users', 'friends', 'conversations', 'messages', 'attachments', 'pending_messages', 'settings', 'connection_metadata']
    const backup = { format: 'chattr-backup', version: 1, exportedAt: Date.now(), data: {} }
    await Promise.all(storeNames.map(async (name) => { backup.data[name] = await getAllRecords(name) }))
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `chattr-backup-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importBackup(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const backup = JSON.parse(await file.text())
      if (backup.format !== 'chattr-backup' || !backup.data || typeof backup.data !== 'object') throw new Error()
      setConfirm({ kind: 'import', backup })
    } catch {
      setConfirm({ kind: 'invalid' })
    } finally {
      event.target.value = ''
    }
  }

  async function runImport(backup) {
    for (const [storeName, records] of Object.entries(backup.data)) {
      if (!Array.isArray(records)) continue
      for (const record of records) await putRecord(storeName, record)
    }
    setConfirm(null)
  }

  async function confirmAction() {
    if (confirm?.kind === 'logout') {
      logout()
      setConfirm(null)
      navigate('/login', { replace: true })
      return
    }
    if (confirm?.kind === 'clear') await clearChatData()
    if (confirm?.kind === 'delete') await deleteProfile()
    if (confirm?.kind === 'import') await runImport(confirm.backup)
    setConfirm(null)
  }

  return (
    <div className="settings-page">
      <header className="page-header"><div><p className="page-kicker">Preferences</p><h1>Settings</h1></div></header>

      <section className="settings-section"><h2>Appearance</h2><div className="appearance-status"><span className="appearance-status-dot" />Dark mode<span className="appearance-status-note">Always on</span></div></section>

      <section className="settings-section"><h2>Privacy and data</h2>
        {profile?.pinVerifier && <button className="settings-row" onClick={() => { lockApp(); navigate('/login', { replace: true }) }}><span className="settings-icon"><LockKeyhole size={18} /></span><div><strong>Lock app</strong><p>Require your local PIN before opening Chattr</p></div></button>}
        <button className="settings-row" onClick={() => setConfirm({ kind: 'logout' })}><span className="settings-icon"><LogOut size={18} /></span><div><strong>Logout</strong><p>End this app session without deleting local data</p></div></button>
        <button className="settings-row" onClick={exportBackup}><span className="settings-icon"><Download size={18} /></span><div><strong>Export backup</strong><p>Download profile, conversations, and saved attachments</p></div></button>
        <button className="settings-row" onClick={() => fileRef.current?.click()}><span className="settings-icon"><Upload size={18} /></span><div><strong>Import backup</strong><p>Merge a validated Chattr backup into this browser</p></div></button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={importBackup} hidden />
        <button className="settings-row danger" onClick={() => setConfirm({ kind: 'clear' })}><span className="settings-icon"><Trash2 size={18} /></span><div><strong>Clear chat history</strong><p>Remove conversations, messages, attachments, and pending drafts</p></div></button>
        <button className="settings-row danger" onClick={() => setConfirm({ kind: 'delete' })}><span className="settings-icon"><Trash2 size={18} /></span><div><strong>Delete local profile</strong><p>Remove profile data from this browser</p></div></button>
      </section>

      <section className="settings-section"><h2>Storage</h2><div className="storage-grid">
        <div><Database size={18} /><strong>{storage.conversations}</strong><span>Conversations</span></div>
        <div><Shield size={18} /><strong>{storage.messages}</strong><span>Saved messages</span></div>
        <div><Database size={18} /><strong>{(storage.bytes / 1024 / 1024).toFixed(1)} MB</strong><span>Attachments</span></div>
      </div></section>

      <section className="settings-section"><h2>Connection</h2><div className="connection-status"><Cable size={18} /><div><strong>{peerStatus === 'online' ? 'Ready to connect' : peerStatus === 'connecting' ? 'Connecting to peer service' : 'Peer service unavailable'}</strong><p>Messages travel directly between devices. Both friends need to be online.</p></div></div><button className="secondary-button" onClick={() => navigate('/friends')}><RotateCcw size={16} /> Open connection setup</button></section>

      {confirm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setConfirm(null)}>
        <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <h2 id="confirm-title">{confirm.kind === 'invalid' ? 'Invalid backup' : confirm.kind === 'import' ? 'Import this backup?' : confirm.kind === 'logout' ? 'Logout from Chattr?' : confirm.kind === 'clear' ? 'Clear chat history?' : 'Delete local profile?'}</h2>
          <p>{confirm.kind === 'invalid' ? 'This file is not a valid Chattr backup.' : confirm.kind === 'logout' ? 'Your profile and chat history will stay in this browser.' : 'This action changes data stored only in this browser.'}</p>
          <div className="modal-actions"><button className="secondary-button" onClick={() => setConfirm(null)}>Cancel</button>{confirm.kind !== 'invalid' && <button className={confirm.kind === 'delete' || confirm.kind === 'clear' ? 'danger-button' : 'primary-button'} onClick={confirmAction}>Confirm</button>}</div>
        </section>
      </div>}
    </div>
  )
}
