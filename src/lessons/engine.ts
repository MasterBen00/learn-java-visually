// A tiny tracer for authoring lessons. A lesson script mutates a model of the JVM
// (thread stacks, heap regions, side panels, console output) and calls step() to
// snapshot it. Every change since the previous snapshot is recorded, so the UI can
// highlight exactly what a line of Java did.

export type Prim = string | number | boolean | null
export interface Ref { ref: string }
export type Val = Prim | Ref

export interface Cell { name: string; value: Val }
export interface Frame { key: string; name: string; vars: Cell[] }
export interface Stack { thread: string; frames: Frame[]; note?: string; state?: string }
export type Tone = 'garbage' | 'muted' | 'hot'
export interface Obj { id: string; type: string; kind: 'object' | 'array'; cells: Cell[]; tone?: Tone; note?: string }
export interface Region { name: string; hint?: string; objs: Obj[] }
export interface Panel { title: string; rows: string[] }
export interface Scene { stacks: Stack[]; regions: Region[]; panels: Panel[]; output: string[]; changed: string[] }

export interface Quiz { question: string; options: string[]; answer: number; why: string }
export interface Step { line: number; title: string; text: string; scene: Scene; quiz?: Quiz }

export type Track = 'Memory model' | 'Collections' | 'Objects & types' | 'Methods & errors' | 'Concurrency' | 'Functional' | 'JVM internals'
export type Level = 'Beginner' | 'Intermediate' | 'Advanced'

export interface Lesson {
  id: string
  title: string
  track: Track
  level: Level
  summary: string
  glyph: string
  code: string[]
  steps: Step[]
  simplifies: string
  reference: { label: string; url: string }
}

export const ref = (id: string): Ref => ({ ref: id })
export const isRef = (value: Val): value is Ref => typeof value === 'object' && value !== null

export function show(value: Val): string {
  if (isRef(value)) return value.ref
  if (value === null) return 'null'
  return String(value)
}

interface TraceOptions { threads?: string[]; regions?: (string | { name: string; hint?: string })[] }

export class Trace {
  readonly code: string[]
  readonly steps: Step[] = []
  private scene: Scene
  private changes = new Set<string>()
  private frameCount = 0

  constructor(source: string, options: TraceOptions = {}) {
    const lines = source.replace(/^\n+/, '').replace(/\s+$/, '').split('\n')
    const indent = Math.min(...lines.filter(line => line.trim()).map(line => line.match(/^ */)![0].length))
    this.code = lines.map(line => line.slice(indent))
    this.scene = {
      stacks: (options.threads ?? ['main']).map(thread => ({ thread, frames: [] })),
      regions: (options.regions ?? ['Heap']).map(region =>
        typeof region === 'string' ? { name: region, objs: [] } : { ...region, objs: [] }),
      panels: [],
      output: [],
      changed: [],
    }
  }

  private stack(thread?: string) {
    const stack = thread ? this.scene.stacks.find(item => item.thread === thread) : this.scene.stacks[0]
    if (!stack) throw new Error(`Unknown thread ${thread}`)
    return stack
  }

  private top(thread?: string) {
    const frame = this.stack(thread).frames.at(-1)
    if (!frame) throw new Error(`No frame on ${thread ?? 'main'}`)
    return frame
  }

  obj(id: string) {
    for (const region of this.scene.regions) {
      const found = region.objs.find(item => item.id === id)
      if (found) return found
    }
    throw new Error(`Unknown object ${id}`)
  }

  call(name: string, vars: Record<string, Val> = {}, thread?: string) {
    const key = `f${++this.frameCount}`
    this.stack(thread).frames.push({ key, name, vars: Object.entries(vars).map(([n, value]) => ({ name: n, value })) })
    this.changes.add(key)
    return this
  }

  ret(thread?: string) {
    const frame = this.stack(thread).frames.pop()
    if (!frame) throw new Error('Nothing to return from')
    return this
  }

  set(name: string, value: Val, thread?: string) {
    const frame = this.top(thread)
    const cell = frame.vars.find(item => item.name === name)
    if (cell) cell.value = value
    else frame.vars.push({ name, value })
    this.changes.add(`${frame.key}.${name}`)
    return this
  }

  unset(name: string, thread?: string) {
    const frame = this.top(thread)
    frame.vars = frame.vars.filter(item => item.name !== name)
    return this
  }

  threadNote(thread: string, note?: string) {
    this.stack(thread).note = note
    this.changes.add(`t:${thread}`)
    return this
  }

  /** Label the top frame, for example "blocked", instead of the default "running". */
  threadState(thread: string, state?: string) {
    this.stack(thread).state = state
    return this
  }

  alloc(id: string, type: string, cells: Record<string, Val> | Val[], options: { region?: string; tone?: Tone; note?: string } = {}) {
    const region = options.region ? this.scene.regions.find(item => item.name === options.region) : this.scene.regions.at(-1)
    if (!region) throw new Error(`Unknown region ${options.region}`)
    if (this.scene.regions.some(r => r.objs.some(o => o.id === id))) throw new Error(`Duplicate object ${id}`)
    const kind = Array.isArray(cells) ? 'array' : 'object'
    const list = Array.isArray(cells)
      ? cells.map((value, index) => ({ name: String(index), value }))
      : Object.entries(cells).map(([name, value]) => ({ name, value }))
    region.objs.push({ id, type, kind, cells: list, tone: options.tone, note: options.note })
    this.changes.add(`o:${id}`)
    return this
  }

  put(id: string, name: string | number, value: Val) {
    const target = this.obj(id)
    const cell = target.cells.find(item => item.name === String(name))
    if (cell) cell.value = value
    else target.cells.push({ name: String(name), value })
    this.changes.add(`o:${id}.${name}`)
    return this
  }

  fill(id: string, values: Val[]) {
    const target = this.obj(id)
    target.cells = values.map((value, index) => ({ name: String(index), value }))
    this.changes.add(`o:${id}`)
    return this
  }

  tone(id: string, tone?: Tone, note?: string) {
    const target = this.obj(id)
    target.tone = tone
    if (note !== undefined) target.note = note || undefined
    this.changes.add(`o:${id}`)
    return this
  }

  move(id: string, regionName: string) {
    const target = this.obj(id)
    for (const region of this.scene.regions) region.objs = region.objs.filter(item => item !== target)
    const region = this.scene.regions.find(item => item.name === regionName)
    if (!region) throw new Error(`Unknown region ${regionName}`)
    region.objs.push(target)
    this.changes.add(`o:${id}`)
    return this
  }

  drop(...ids: string[]) {
    for (const id of ids) {
      this.obj(id)
      for (const region of this.scene.regions) region.objs = region.objs.filter(item => item.id !== id)
    }
    return this
  }

  out(text: string) {
    this.scene.output.push(text)
    this.changes.add('out')
    return this
  }

  panel(title: string, rows: string[]) {
    const existing = this.scene.panels.find(item => item.title === title)
    if (existing) existing.rows = rows
    else this.scene.panels.push({ title, rows })
    this.changes.add(`p:${title}`)
    return this
  }

  unpanel(...titles: string[]) {
    this.scene.panels = this.scene.panels.filter(item => !titles.includes(item.title))
    return this
  }

  /** Resolve a line by number or by a substring that must appear on exactly one line. */
  line(at: number | string) {
    if (typeof at === 'number') {
      if (at < 1 || at > this.code.length) throw new Error(`Line ${at} out of range`)
      return at
    }
    const hits = this.code.flatMap((text, index) => (text.includes(at) ? [index + 1] : []))
    if (hits.length !== 1) throw new Error(`"${at}" matches ${hits.length} lines`)
    return hits[0]
  }

  step(at: number | string, title: string, text: string, quiz?: Quiz) {
    const scene = structuredClone(this.scene)
    scene.changed = [...this.changes]
    this.changes.clear()
    this.steps.push({ line: this.line(at), title, text, scene, quiz })
    return this
  }
}

export function javaHash(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index++) hash = (Math.imul(31, hash) + value.charCodeAt(index)) | 0
  return hash
}

export function bucketIndex(hash: number, capacity: number) {
  return (hash ^ (hash >>> 16)) & (capacity - 1)
}
