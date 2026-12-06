import { Trace, ref } from './engine.ts'

export const raceThreads = ['T1', 'T2'] as const
export type RaceThread = typeof raceThreads[number]
export type CounterMode = 'plain' | 'atomic' | 'synchronized'

const plainTurns = ['read', 'add', 'write'] as const
const atomicTurns = ['increment'] as const

export function raceSource(mode: CounterMode) {
  const atomic = mode === 'atomic'
  const header = atomic ? 'import java.util.concurrent.atomic.AtomicInteger;' : 'class Counter { int count; }'
  const increment = mode === 'synchronized'
    ? '{ synchronized (c) { c.count++; } }'
    : atomic ? 'c.incrementAndGet()' : 'c.count++'
  return `${header}

void main() throws Exception {
    var c = new ${atomic ? 'AtomicInteger()' : 'Counter()'};
    Runnable task = () -> ${increment};
    var t1 = Thread.ofPlatform().start(task);
    var t2 = Thread.ofPlatform().start(task);
    t1.join(); t2.join();
    IO.println(${atomic ? 'c.get()' : 'c.count'});
}`
}

export function canSchedule(schedule: readonly RaceThread[], thread: RaceThread) {
  return schedule.filter(choice => choice === thread).length < plainTurns.length
}

/** Each recorded choice corresponds to one turn, including turns of finished threads. */
export function raceReplay(schedule: readonly RaceThread[], mode: CounterMode): Trace {
  const operations = mode === 'plain' ? plainTurns : atomicTurns
  const synchronized = mode === 'synchronized'
  const trace = new Trace(raceSource(mode), { threads: ['main', ...raceThreads] })
  const progress = { T1: 0, T2: 0 }
  const register = { T1: 0, T2: 0 }
  const field = mode === 'atomic' ? 'value' : 'count'
  let count = 0
  let printed = false

  trace.alloc('@1', mode === 'atomic' ? 'AtomicInteger' : 'Counter', { [field]: count }, { note: 'shared' })
    .call('main()', { c: ref('@1') })
    .threadNote('main', 'waiting at join()')
  for (const thread of raceThreads) trace.call('run()', { c: ref('@1') }, thread).threadNote(thread, 'ready')
  trace.step('Runnable task', 'Both threads are ready',
    mode === 'plain'
      ? 'Choose a thread to read, add, or write. Both threads share the same counter.'
      : synchronized
        ? 'The model schedules the whole synchronized block in one turn. Both threads use the same monitor.'
        : 'Each thread increments the current shared value in one operation on its first turn.')

  for (const thread of schedule) {
    const operation = operations[progress[thread]]
    let title = `${thread} is finished`
    let text = `This turn stays in the recorded order. The counter remains ${count}.`
    if (operation) {
      progress[thread]++
      switch (operation) {
        case 'read':
          register[thread] = count
          trace.set('temp', count, thread)
          title = `${thread} reads ${count}`
          text = `${thread} copies the shared counter into its own temporary value.`
          break
        case 'add':
          register[thread]++
          trace.set('temp', register[thread], thread)
          title = `${thread} adds 1`
          text = `${thread} updates its temporary value to ${register[thread]}. The shared counter stays at ${count}.`
          break
        case 'write': {
          const changed = count !== register[thread]
          count = register[thread]
          trace.put('@1', field, count)
          title = `${thread} writes ${count}`
          text = changed
            ? `${thread} copies its temporary value back to the shared counter.`
            : `${thread} writes the same value already in the counter. One increment is lost.`
          break
        }
        case 'increment':
          trace.put('@1', field, ++count)
          title = synchronized ? `${thread} increments under lock to ${count}` : `${thread} increments to ${count}`
          text = synchronized
            ? `${thread} acquires the counter monitor, reads, adds, writes, and releases it without another thread entering.`
            : 'The atomic operation adds one to the current shared value and finishes this thread.'
          break
      }
      const next = operations[progress[thread]]
      if (next) trace.threadNote(thread, `next: ${next}`)
      else trace.ret(thread).threadNote(thread, 'finished')
    }
    const finishing = !printed && progress.T1 === operations.length && progress.T2 === operations.length
    if (finishing) {
      printed = true
      trace.out(String(count)).threadNote('main', 'finished')
      text += ` Both threads have finished, so main prints ${count}.`
    }
    trace.step(finishing ? 'IO.println' : 'Runnable task', title, text)
  }
  return trace
}
