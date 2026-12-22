'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BookOpenCheck,
  Command,
  Database,
  FileCheck2,
  FileSearch,
  Headphones,
  LayoutDashboard,
  MessageSquareText,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'

export type WorkspaceCommand =
  | { kind: 'case'; id: string }
  | { kind: 'customer'; name: string }
  | { kind: 'commitment'; promise: string; customer: string }
  | { kind: 'create-case' }
  | { kind: 'create-customer' }
  | { kind: 'create-commitment' }

export type PaletteAction =
  | { kind: 'navigate'; module: string }
  | { kind: 'workspace'; module: string; command: WorkspaceCommand }

export type CommandPaletteProps = {
  open: boolean
  onClose: () => void
  onSelect: (action: PaletteAction) => void
  modules: string[]
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
}

type PaletteItem = {
  id: string
  title: string
  description: string
  group: 'Quick actions' | 'Modules' | 'Customers' | 'Cases' | 'Commitments'
  icon: LucideIcon
  action: PaletteAction
}

const moduleIcons: Record<string, LucideIcon> = {
  'Command centre': LayoutDashboard,
  Customers: UsersRound,
  'Support inbox': MessageSquareText,
  'Continuity graph': Activity,
  'Promise ledger': BookOpenCheck,
  'Resolution intelligence': FileCheck2,
  'Contradiction watch': AlertTriangle,
  'AI copilot': Sparkles,
  'Memory explorer': Database,
  'Memory impact lab': FileSearch,
  'Voice intelligence': Headphones,
  Analytics: Activity,
  'Security & audit': ShieldCheck,
  'Workflow studio': Workflow,
  Settings: Settings2,
}

const quickActions: PaletteItem[] = [
  { id: 'create-case', title: 'Create a case', description: 'Open a new case in the local support inbox', group: 'Quick actions', icon: Plus, action: { kind: 'workspace', module: 'Support inbox', command: { kind: 'create-case' } } },
  { id: 'create-customer', title: 'Add a customer', description: 'Create a customer profile in this browser preview', group: 'Quick actions', icon: Plus, action: { kind: 'workspace', module: 'Customers', command: { kind: 'create-customer' } } },
  { id: 'create-commitment', title: 'Add a commitment', description: 'Record a customer promise and its due date', group: 'Quick actions', icon: Plus, action: { kind: 'workspace', module: 'Promise ledger', command: { kind: 'create-commitment' } } },
]

function matches(value: string, query: string): boolean {
  return value.toLocaleLowerCase().includes(query.toLocaleLowerCase())
}

export function CommandPalette({ open, onClose, onSelect, modules, customers, records, commitments }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const dialogRef = useRef<HTMLElement | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim()
    const moduleItems: PaletteItem[] = modules
      .filter((module) => !trimmed || matches(module, trimmed))
      .map((module) => ({
        id: `module:${module}`,
        title: module,
        description: 'Open workspace module',
        group: 'Modules',
        icon: moduleIcons[module] ?? Command,
        action: { kind: 'navigate', module },
      }))

    if (!trimmed) return [...quickActions, ...moduleItems]

    const customerItems: PaletteItem[] = customers
      .filter((customer) => matches(`${customer.name} ${customer.owner} ${customer.email ?? ''} ${customer.tier}`, trimmed))
      .slice(0, 5)
      .map((customer) => ({
        id: `customer:${customer.name}`,
        title: customer.name,
        description: `${customer.tier} · ${customer.owner} · ${customer.health}`,
        group: 'Customers',
        icon: UsersRound,
        action: { kind: 'workspace', module: 'Customers', command: { kind: 'customer', name: customer.name } },
      }))

    const caseItems: PaletteItem[] = records
      .filter((record) => matches(`${record.id} ${record.title} ${record.customer} ${record.owner} ${record.detail}`, trimmed))
      .slice(0, 5)
      .map((record) => ({
        id: `case:${record.id}`,
        title: record.title,
        description: `${record.id} · ${record.customer} · ${record.status}`,
        group: 'Cases',
        icon: MessageSquareText,
        action: { kind: 'workspace', module: 'Support inbox', command: { kind: 'case', id: record.id } },
      }))

    const commitmentItems: PaletteItem[] = commitments
      .filter((item) => matches(`${item.promise} ${item.customer} ${item.owner} ${item.status}`, trimmed))
      .slice(0, 5)
      .map((item) => ({
        id: `commitment:${item.customer}:${item.promise}`,
        title: item.promise,
        description: `${item.customer} · ${item.owner} · ${item.status}`,
        group: 'Commitments',
        icon: BookOpenCheck,
        action: { kind: 'workspace', module: 'Promise ledger', command: { kind: 'commitment', promise: item.promise, customer: item.customer } },
      }))

    const filteredActions = quickActions.filter((item) => matches(`${item.title} ${item.description}`, trimmed))
    return [...filteredActions, ...moduleItems, ...customerItems, ...caseItems, ...commitmentItems]
  }, [query, modules, customers, records, commitments])

  useEffect(() => {
    if (!open) return
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setQuery('')
    setActiveIndex(0)
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => {
      window.cancelAnimationFrame(frame)
      returnFocusRef.current?.focus()
      returnFocusRef.current = null
    }
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
    optionRefs.current = []
  }, [query])

  useEffect(() => {
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowDown' && items.length) {
        event.preventDefault()
        setActiveIndex((current) => (current + 1) % items.length)
      } else if (event.key === 'ArrowUp' && items.length) {
        event.preventDefault()
        setActiveIndex((current) => (current - 1 + items.length) % items.length)
      } else if (event.key === 'Tab') {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
        if (!focusable?.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (!first || !last) return
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      } else if (event.key === 'Enter' && items[activeIndex]) {
        event.preventDefault()
        onSelect(items[activeIndex].action)
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, items, activeIndex, onClose, onSelect])

  if (!open) return null

  const groups = ['Quick actions', 'Modules', 'Customers', 'Cases', 'Commitments'] as const
  return <div className="command-palette-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialogRef} className="command-palette" role="dialog" aria-modal="true" aria-labelledby="command-palette-title" aria-describedby="command-palette-help">
      <h2 id="command-palette-title" className="sr-only">HEILOS IQ command palette</h2>
      <p id="command-palette-help" className="sr-only">Search workspaces and local records. Use the arrow keys to move through results, Enter to open a result, and Escape to close.</p>
      <div className="command-palette-search"><Search size={18} /><input ref={inputRef} role="combobox" aria-expanded="true" aria-haspopup="listbox" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search modules, people, cases and promises..." aria-label="Search HEILOS IQ" aria-controls="command-palette-results" aria-activedescendant={items[activeIndex] ? `command-option-${activeIndex}` : undefined} aria-autocomplete="list" /><kbd>ESC</kbd><button type="button" className="workspace-icon-button" aria-label="Close command palette" onClick={onClose}>×</button></div>
      <div className="command-palette-body" id="command-palette-results" role="listbox" aria-label="Command suggestions">
        {items.length ? groups.map((group) => {
          const groupedItems = items.filter((item) => item.group === group)
          if (!groupedItems.length) return null
          return <div className="command-palette-group" key={group} role="group" aria-label={group}>
            <span className="command-palette-group-label" aria-hidden="true">{group}</span>
            {groupedItems.map((item) => {
              const index = items.findIndex((candidate) => candidate.id === item.id)
              const Icon = item.icon
              return <button ref={(node: HTMLButtonElement | null) => { optionRefs.current[index] = node }} type="button" key={item.id} id={`command-option-${index}`} role="option" aria-selected={activeIndex === index} className={`command-palette-option ${activeIndex === index ? 'active' : ''}`} onMouseEnter={() => setActiveIndex(index)} onClick={() => { onSelect(item.action); onClose() }}>
                <span className="command-palette-icon"><Icon size={16} /></span><span className="command-palette-copy"><strong>{item.title}</strong><small>{item.description}</small></span><span className="command-palette-enter">↵</span>
              </button>
            })}
          </div>
        }) : <div className="command-palette-empty"><Search size={18} /><strong>No matching records</strong><span>Try a customer name, case ID, owner or module.</span></div>}
      </div>
      <footer className="command-palette-footer"><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>↵</kbd> Open</span><span><kbd>esc</kbd> Close</span><span className="command-palette-brand"><Command size={12} /> HEILOS IQ</span></footer>
    </section>
  </div>
}
