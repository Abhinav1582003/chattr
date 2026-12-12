import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { APP_CONFIG } from '../constants/config'

export default function CreateProfile() {
  const navigate = useNavigate()
  const { createProfile } = useAuth()
  const fileRef = useRef(null)
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [pin, setPin] = useState('')
  const [avatar, setAvatar] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function handleAvatar(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
      setError('Choose an image smaller than 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => setAvatar(String(reader.result))
    reader.readAsDataURL(file)
  }

  async function handleSubmit(event) {
    event.preventEvent?.()
    event.preventDefault()
    if (displayName.trim().length < 2) {
      setError('Enter a display name with at least 2 characters.')
      return
    }
    if (pin && !/^\d{4,8}$/.test(pin)) {
      setError('Use a 4 to 8 digit local PIN.')
      return
    }
    setError('')
    setSaving(true)
    try {
      await createProfile({ displayName, bio, pin, avatar })
      navigate('/chats', { replace: true })
    } catch {
      setError('Could not save your local profile. Check browser storage permissions.')
      setSaving(false)
    }
  }

  return (
    <main className="profile-create-page">
      <header className="profile-create-header">
        <button className="icon-button" onClick={() => navigate('/welcome')} aria-label="Back"><ArrowLeft size={19} /></button>
        <span className="wordmark"><span className="brand-mark">C</span>{APP_CONFIG.name}</span>
      </header>
      <form className="profile-create-form" onSubmit={handleSubmit}>
        <div className="form-heading">
          <p className="eyebrow">Your device identity</p>
          <h1>Create your profile</h1>
          <p>This stays in this browser. It does not create an online account or make you discoverable.</p>
        </div>

        <button type="button" className="avatar-picker" onClick={() => fileRef.current?.click()} aria-label="Add profile picture">
          {avatar ? <img src={avatar} alt="Profile preview" /> : <Camera size={22} />}
        </button>
        <input ref={fileRef} type="file" accept="image/*" onChange={handleAvatar} hidden />

        <label className="field">
          <span>Display name</span>
          <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="How should friends call you?" maxLength={40} />
        </label>
        <label className="field">
          <span>Bio <em>Optional</em></span>
          <textarea value={bio} onChange={(event) => setBio(event.target.value)} placeholder="A short introduction" maxLength={120} rows={3} />
        </label>
        <label className="field">
          <span>Local PIN <em>Optional</em></span>
          <input value={pin} onChange={(event) => setPin(event.target.value)} type="password" inputMode="numeric" placeholder="4 to 8 digits" maxLength={8} />
          <small>This is a local convenience check, not server authentication.</small>
        </label>

        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="primary-button form-submit" disabled={saving} type="submit">
          {saving ? 'Saving locally...' : 'Continue'} <ArrowRight size={18} />
        </button>
      </form>
    </main>
  )
}
