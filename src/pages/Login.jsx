import { useState } from 'react'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { APP_CONFIG } from '../constants/config'

export default function Login() {
  const navigate = useNavigate()
  const { profile, verifyPin, login } = useAuth()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [verifying, setVerifying] = useState(false)

  function continueWithoutPin() {
    login()
    navigate('/chats', { replace: true })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setVerifying(true)

    try {
      const matches = await verifyPin(pin)
      if (matches) navigate('/chats', { replace: true })
      else setError('Incorrect PIN. Try again.')
    } catch {
      setError('Could not verify the local PIN.')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand"><span className="brand-mark brand-mark-large">C</span><strong>{APP_CONFIG.name}</strong></div>
        <div className="login-avatar avatar profile-avatar">
          {profile?.avatar ? <img src={profile.avatar} alt="" /> : <span>{profile?.displayName?.charAt(0)?.toUpperCase()}</span>}
        </div>
        <h1>Welcome back</h1>
        <p>{profile?.displayName}</p>
        {profile?.pinVerifier ? <form onSubmit={handleSubmit}>
          <label className="field">
            <span><LockKeyhole size={14} /> Local PIN</span>
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              placeholder="Enter your PIN"
              autoFocus
              required
            />
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button form-submit" type="submit" disabled={verifying || pin.length < 4}>
            {verifying ? 'Checking...' : 'Unlock'} <ArrowRight size={18} />
          </button>
        </form> : <button className="primary-button form-submit" type="button" onClick={continueWithoutPin}>Continue <ArrowRight size={18} /></button>}
        <small className="login-note">This PIN unlocks the local profile on this browser. It is not account authentication.</small>
      </section>
    </main>
  )
}
