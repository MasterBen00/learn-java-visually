import { ref } from 'vue'

const DONE = 'ljv:done'
const LAST = 'ljv:last'

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode: progress just isn't saved */ }
}

type Visit = { id: string; step: number; view?: 'experiment' }

function readCompleted(): string[] {
  const saved = read(DONE)
  return Array.isArray(saved) ? [...new Set(saved.filter((id): id is string => typeof id === 'string' && !!id))] : []
}

function readVisit(): Visit | null {
  const saved = read(LAST)
  if (!saved || typeof saved !== 'object') return null
  const { id, step, view } = saved as Partial<Record<keyof Visit, unknown>>
  if (typeof id !== 'string' || !id || typeof step !== 'number' || !Number.isSafeInteger(step) || step < 1) return null
  return view === 'experiment' ? { id, step, view } : { id, step }
}

export const completed = ref(readCompleted())
export const lastVisited = ref(readVisit())

export function markDone(id: string) {
  if (completed.value.includes(id)) return
  completed.value = [...completed.value, id]
  write(DONE, completed.value)
}

export function remember(id: string, step: number, view?: Visit['view']) {
  lastVisited.value = { id, step, view }
  write(LAST, lastVisited.value)
}

export type Theme = 'dark' | 'light'
export const theme = ref<Theme>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme.value
  try { localStorage.setItem('ljv:theme', theme.value) } catch { /* ignore */ }
}
