import { createContext, useContext, useEffect, useState } from 'react'
import { getAllRecords, putRecord, clearStore } from '../services/database/db'

const AuthContext = createContext(null)
const SESSION_STATE_KEY = 'chattr-session-state'

function readSessionState() {
  try {
    return window.sessionStorage.getItem(SESSION_STATE_KEY)
  } catch {
    return null
  }
}

function writeSessionState(value) {
  try {
    if (value) window.sessionStorage.setItem(SESSION_STATE_KEY, value)
    else window.sessionStorage.removeItem(SESSION_STATE_KEY)
  } catch {}
}

export function AuthProvider({ children }) {
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [locked, setLocked] = useState(false)
  const [loggedOut, setLoggedOut] = useState(false)

  useEffect(() => {
    getAllRecords('users').then((users) => {
      const savedProfile = users[0] ?? null
      const sessionState = readSessionState()
      setProfile(savedProfile)
      setLocked(Boolean(savedProfile?.pinVerifier) && sessionState === 'locked')
      setLoggedOut(sessionState === 'logged-out')
      if (!savedProfile) writeSessionState(null)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  async function createProfile(data) {
    const profileRecord = {
      id: crypto.randomUUID(),
      displayName: data.displayName.trim(),
      avatar: data.avatar || null,
      bio: data.bio?.trim() || '',
      pinVerifier: data.pin ? await createPinVerifier(data.pin) : null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    await putRecord('users', profileRecord)
    writeSessionState(null)
    setProfile(profileRecord)
    setLocked(false)
    setLoggedOut(false)
  }

  async function updateProfile(data) {
    if (!profile) return
    const next = { ...profile, ...data, updatedAt: Date.now() }
    await putRecord('users', next)
    setProfile(next)
  }

  async function deleteProfile() {
    await Promise.all([
      'users', 'friends', 'conversations', 'messages', 'attachments',
      'pending_messages', 'settings', 'connection_metadata', 'app_meta',
    ].map(clearStore))
    writeSessionState(null)
    setProfile(null)
    setLocked(false)
    setLoggedOut(false)
  }

  async function verifyPin(pin) {
    if (!profile?.pinVerifier) {
      setLocked(false)
      return true
    }

    const verifier = profile.pinVerifier
    const salt = new Uint8Array(verifier.salt)
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: verifier.iterations, hash: 'SHA-256' }, key, 256)
    const candidate = Array.from(new Uint8Array(bits))
    const matches = candidate.length === verifier.hash.length && candidate.every((byte, index) => byte === verifier.hash[index])

    if (matches) setLocked(false)
    if (matches) writeSessionState(null)
    return matches
  }

  function lockApp() {
    if (profile?.pinVerifier) {
      writeSessionState('locked')
      setLocked(true)
    }
  }

  function logout() {
    writeSessionState('logged-out')
    setLoggedOut(true)
    if (profile?.pinVerifier) setLocked(true)
  }

  function login() {
    writeSessionState(null)
    setLocked(false)
    setLoggedOut(false)
  }

  return (
    <AuthContext.Provider value={{ profile, loading, locked, loggedOut, createProfile, updateProfile, deleteProfile, verifyPin, lockApp, logout, login }}>
      {children}
    </AuthContext.Provider>
  )
}

async function createPinVerifier(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256)
  return {
    algorithm: 'PBKDF2-SHA256',
    iterations: 120000,
    salt: Array.from(salt),
    hash: Array.from(new Uint8Array(bits)),
  }
}

export function useAuth() {
  return useContext(AuthContext)
}
