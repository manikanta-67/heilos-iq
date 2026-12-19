'use client'

import { useState } from 'react'
import { Check, ChevronDown, Laptop, Moon, Sun } from 'lucide-react'
import { useTheme } from '@/components/theme-provider'

type ThemeMode = 'light' | 'dark' | 'system'
const options: Array<{ value: ThemeMode; label: string; description: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light mode', description: 'A bright, warm-neutral workspace.', icon: Sun },
  { value: 'dark', label: 'Dark mode', description: 'Deep graphite for low-light work.', icon: Moon },
  { value: 'system', label: 'System mode', description: 'Follow your device appearance.', icon: Laptop },
]

export function ThemeSelector({ variant = 'compact' }: { variant?: 'compact' | 'full' }) {
  const { mode, resolvedTheme, setMode } = useTheme()
  const [open, setOpen] = useState(false)
  const CurrentIcon = resolvedTheme === 'dark' ? Moon : Sun

  if (variant === 'full') {
    return <div className="theme-settings-picker" role="group" aria-label="Appearance theme">
      {options.map(({ value, label, description, icon: Icon }) => <button key={value} type="button" className={`theme-choice ${mode === value ? 'selected' : ''}`} aria-pressed={mode === value} onClick={() => setMode(value)}>
        <span className="theme-choice-icon"><Icon size={18} /></span>
        <span className="theme-choice-copy"><strong>{label}</strong><small>{description}</small></span>
        <span className="theme-choice-check">{mode === value && <Check size={15} />}</span>
      </button>)}
      <p className="theme-settings-note">Current appearance: <strong>{resolvedTheme === 'dark' ? 'Dark' : 'Light'}</strong>{mode === 'system' ? ' · following your device setting' : ' · saved in this browser'}</p>
    </div>
  }

  return <div className="theme-control">
    <button type="button" className="theme-trigger icon-button" aria-label={`Theme: ${mode} mode`} aria-expanded={open} title={`Theme: ${mode} mode`} onClick={() => setOpen((value) => !value)}>
      <CurrentIcon size={17} /><span>Theme</span><ChevronDown size={12} />
    </button>
    {open && <div className="theme-menu" role="menu" aria-label="Choose appearance">
      {options.map(({ value, label, icon: Icon }) => <button key={value} type="button" role="menuitemradio" aria-checked={mode === value} onClick={() => { setMode(value); setOpen(false) }}>
        <Icon size={15} /><span>{label}</span>{mode === value && <Check size={14} />}
      </button>)}
    </div>}
  </div>
}
