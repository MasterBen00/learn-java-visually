import type { Lesson, Track } from './engine.ts'
import { memoryLessons } from './memory.ts'
import { collectionLessons } from './collections.ts'
import { objectLessons, methodLessons } from './objects.ts'
import { concurrencyLessons, functionalLessons, jvmLessons } from './runtime.ts'

export const lessons: Lesson[] = [
  ...memoryLessons,
  ...collectionLessons,
  ...objectLessons,
  ...methodLessons,
  ...functionalLessons,
  ...concurrencyLessons,
  ...jvmLessons,
]

export const tracks: { name: Track; blurb: string }[] = [
  { name: 'Memory model', blurb: 'Frames, references and what really lives on the heap.' },
  { name: 'Collections', blurb: 'The data structures behind the java.util classes you use daily.' },
  { name: 'Objects & types', blurb: 'Dispatch, records, sealed types and pattern matching.' },
  { name: 'Methods & errors', blurb: 'The call stack, recursion and exceptions.' },
  { name: 'Functional', blurb: 'Lambdas and lazy stream pipelines.' },
  { name: 'Concurrency', blurb: 'Shared state, visibility, locks and virtual threads.' },
  { name: 'JVM internals', blurb: 'How the garbage collector reclaims memory.' },
]

export const lessonById = (id: string) => lessons.find(lesson => lesson.id === id)

/** Rough reading time: about 25 seconds per step, rounded up to whole minutes. */
export const minutes = (lesson: Lesson) => Math.max(2, Math.ceil((lesson.steps.length * 25) / 60))

export type { Lesson, Step, Scene, Obj, Cell, Val, Quiz, Track } from './engine.ts'
