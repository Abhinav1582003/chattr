import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AppShell from '../components/layout/AppShell'

const Welcome = lazy(() => import('../pages/Welcome'))
const CreateProfile = lazy(() => import('../pages/CreateProfile'))
const Dashboard = lazy(() => import('../pages/Dashboard'))
const Chat = lazy(() => import('../pages/Chat'))
const Friends = lazy(() => import('../pages/Friends'))
const Profile = lazy(() => import('../pages/Profile'))
const Settings = lazy(() => import('../pages/Settings'))
const Login = lazy(() => import('../pages/Login'))

function RouteLoader() {
  return <div className="route-loader" aria-label="Loading" />
}

export default function App() {
  const { profile, loading, locked, loggedOut } = useAuth()

  if (loading) return <RouteLoader />

  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        {!profile && <Route path="/welcome" element={<Welcome />} />}
        {!profile && <Route path="/create-profile" element={<CreateProfile />} />}
        {!profile && <Route path="*" element={<Navigate to="/welcome" replace />} />}
        {profile && (locked || loggedOut) && <Route path="/login" element={<Login />} />}
        {profile && (locked || loggedOut) && <Route path="*" element={<Login />} />}
        {profile && !locked && !loggedOut && (
          <Route element={<AppShell />}>
            <Route path="/" element={<Navigate to="/chats" replace />} />
            <Route path="/chats" element={<Dashboard />} />
            <Route path="/chats/:friendId" element={<Chat />} />
            <Route path="/friends" element={<Friends />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        )}
        {profile && !locked && !loggedOut && <Route path="*" element={<Navigate to="/chats" replace />} />}
      </Routes>
    </Suspense>
  )
}
