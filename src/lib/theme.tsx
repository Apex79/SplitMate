import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Moon, Sun, Monitor } from 'lucide-react'

type Theme = 'system' | 'light' | 'dark'
const ThemeContext = createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({
  theme: 'system',
  setTheme() {},
})
const themes: Record<Theme, typeof Sun> = { system: Monitor, light: Sun, dark: Moon }

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const current = localStorage.getItem('splitmate-theme')
    return current === 'light' || current === 'dark' ? current : 'system'
  })
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
    }
    apply()
    localStorage.setItem('splitmate-theme', theme)
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}

export function ThemeControl({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useContext(ThemeContext)
  const Icon = themes[theme]
  if (compact)
    return (
      <button
        className="icon-button"
        title={`Theme: ${theme}`}
        aria-label={`Change theme. Current: ${theme}`}
        onClick={() =>
          setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system')
        }
      >
        <Icon size={18} />
      </button>
    )
  return (
    <div className="segmented" aria-label="Theme">
      {(Object.keys(themes) as Theme[]).map((value) => {
        const ItemIcon = themes[value]
        return (
          <button key={value} aria-pressed={theme === value} onClick={() => setTheme(value)}>
            <ItemIcon size={16} />
            {value}
          </button>
        )
      })}
    </div>
  )
}
