import { createContext, useContext, useEffect } from 'react'
import { getRecord, putRecord } from '../services/database/db'

const ThemeContext = createContext(null)

export function ThemeProvider({ children }) {
  useEffect(() => {
    document.documentElement.dataset.theme = 'dark'
    getRecord('settings', 'theme').then((saved) => {
      if (saved?.value !== 'dark') putRecord('settings', { id: 'theme', value: 'dark' }).catch(() => {})
    }).catch(() => {})
  }, [])

  return <ThemeContext.Provider value={{ theme: 'dark' }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}
