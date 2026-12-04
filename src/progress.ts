import { ref } from 'vue'

const DONE = 'ljv:done'
const LAST = 'ljv:last'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode: progress just isn't saved */ }
}

export const completed = ref<string[]>(read(DONE, []))
type Visit = { id: string; step: number; view?: 'experiment' }
export const lastVisited = ref<Visit | null>(read(LAST, null))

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
