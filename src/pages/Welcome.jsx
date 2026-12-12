import { ArrowRight, LockKeyhole, MonitorSmartphone, ShieldCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { APP_CONFIG } from '../constants/config'

export default function Welcome() {
  const navigate = useNavigate()

  return (
    <main className="welcome-page">
      <header className="welcome-header">
        <div className="wordmark"><span className="brand-mark brand-mark-large">C</span><span>{APP_CONFIG.name}</span></div>
        <button className="text-button" onClick={() => navigate('/create-profile')}>Get started <ArrowRight size={16} /></button>
      </header>

      <section className="welcome-content">
        <div className="welcome-copy">
          <div className="eyebrow"><ShieldCheck size={15} /> Private by default</div>
          <h1>Conversation,<br /><span>close and direct.</span></h1>
          <p className="welcome-lead">A quiet place for one-to-one conversations. Your profile and chat history stay in this browser, on this device.</p>
          <button className="primary-button welcome-button" onClick={() => navigate('/create-profile')}>
            Create your profile <ArrowRight size={18} />
          </button>
          <div className="privacy-note"><LockKeyhole size={15} /> No account or central message database</div>
        </div>

        <div className="welcome-visual" aria-label="Private conversation preview">
          <div className="visual-topbar"><span /><span /><span /></div>
          <div className="visual-conversation">
            <div className="visual-contact">
              <div className="avatar avatar-coral">M</div>
              <div><strong>Private chat</strong><small>Invitation connection</small></div>
            </div>
            <div className="preview-bubbles">
              <div className="preview-bubble incoming">A good place for a quiet conversation.</div>
              <div className="preview-bubble outgoing">Exactly. Just us, and this device.</div>
              <div className="preview-bubble incoming short"><MonitorSmartphone size={16} /> Local-first</div>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
