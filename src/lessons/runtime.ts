import { Trace, ref } from './engine.ts'
import type { Lesson } from './engine.ts'

const API = 'https://docs.oracle.com/en/java/javase/25/docs/api/java.base/'

function race(): Lesson {
  const t = new Trace(`
    class Counter { int count; }

    void main() throws Exception {
        var c = new Counter();
        Runnable task = () -> c.count++;
        var t1 = Thread.ofPlatform().start(task);
        var t2 = Thread.ofPlatform().start(task);
        t1.join(); t2.join();
        IO.println(c.count);
    }
  `, { threads: ['main', 'T1', 'T2'] })
  t.threadNote('T1', 'not started').threadNote('T2', 'not started')
  t.call('main()').step('void main()', 'One thread so far', 'Every thread has its own stack. The heap is shared by all of them.')
  t.alloc('@1', 'Counter', { count: 0 }, { note: 'shared' }).set('c', ref('@1'))
    .step('var c = new Counter()', 'Shared state', 'One Counter on the heap. Any thread that can reach it can change it.')
  t.alloc('@2', 'lambda (Runnable)', { c: ref('@1') }, { note: 'captures c' }).set('task', ref('@2'))
    .panel('count++ is really three steps', ['1. read count into a register', '2. add 1', '3. write it back'])
    .step('Runnable task', 'A task that increments', 'count++ looks atomic, but it is a read, an add and a write. Another thread can run in between.')
  t.threadNote('T1').call('run()', { this: ref('@2') }, 'T1').set('t1', 'Thread[T1]')
    .step('var t1', 'Start T1', 'start() creates a real OS thread with its own stack and runs the lambda there.')
  t.threadNote('T2').call('run()', { this: ref('@2') }, 'T2').set('t2', 'Thread[T2]')
    .step('var t2', 'Start T2', 'A second thread runs the same lambda on the same Counter. The scheduler decides who runs when.')
  t.set('read', 0, 'T1').step('Runnable task', 'T1 reads 0', 'T1 executes step 1 of count++ and reads 0.')
  t.set('read', 0, 'T2').step('Runnable task', 'T2 reads 0 too', 'Before T1 writes, the scheduler lets T2 run. It also reads 0.', {
    question: 'Both threads have read 0. What will main print?',
    options: ['1', '2', '0', 'Always 2, Java makes ++ atomic'],
    answer: 0,
    why: 'Each thread computes 0 + 1 and writes 1. The second write overwrites the first: a lost update.',
  })
  t.put('@1', 'count', 1).ret('T1').threadNote('T1', 'finished').step('Runnable task', 'T1 writes 1', 'T1 adds 1 to the 0 it read and writes 1. Its thread ends.')
  t.put('@1', 'count', 1).ret('T2').threadNote('T2', 'finished').step('Runnable task', 'T2 writes 1', 'T2 also writes 0 + 1 = 1, overwriting T1’s result. One increment is lost.')
  t.out('1').panel('Fixes', ['AtomicInteger.incrementAndGet(): one atomic compare-and-set', 'synchronized (lock) { count++; }', 'or avoid shared mutable state'])
    .unpanel('count++ is really three steps')
    .step('IO.println(c.count)', 'Prints 1, not 2', 'join() waits for both threads. With this interleaving the result is 1. Most runs print 2, which is exactly why race conditions are hard to find.')
  return {
    id: 'race-condition', title: 'Threads & a race condition', track: 'Concurrency', level: 'Advanced', glyph: '⇉',
    summary: 'Two threads, one counter, and the lost update hiding inside count++.',
    code: t.code, steps: t.steps,
    simplifies: 'This is one possible interleaving, scripted to show the bug. Without synchronization the Java memory model also allows threads to see stale values from CPU caches. Thread objects are shown only as the T1 and T2 stacks.',
    reference: { label: 'JLS 25 §17.4 Memory model', url: 'https://docs.oracle.com/javase/specs/jls/se25/html/jls-17.html#jls-17.4' },
  }
}

function virtualThreads(): Lesson {
  const t = new Trace(`
    void main() throws Exception {
        try (var exec = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 3; i++) {
                int id = i;
                exec.submit(() -> {
                    Thread.sleep(100);
                    return id;
                });
            }
        }
        IO.println("all done");
    }
  `, { threads: ['main', 'carrier 1', 'carrier 2'] })
  t.threadNote('carrier 1', 'idle').threadNote('carrier 2', 'idle')
  t.call('main()').step('void main()', 'Platform threads', 'main runs on a normal platform (OS) thread. Two carrier threads in a ForkJoinPool will run virtual threads.')
  t.alloc('@ex', 'ExecutorService', { kind: '"virtual thread per task"' }).set('exec', ref('@ex'))
    .step('try (var exec', 'A virtual-thread executor', 'Each submitted task gets its own virtual thread. They are cheap objects, so one per task is fine.')
  t.set('i', 0).set('id', 0).alloc('@v0', 'VirtualThread', { id: 0, state: 'NEW' })
    .step('exec.submit', 'Submit task 0', 'submit creates a virtual thread, a small heap object, and schedules it.')
  t.set('i', 2).set('id', 2).alloc('@v1', 'VirtualThread', { id: 1, state: 'NEW' }).alloc('@v2', 'VirtualThread', { id: 2, state: 'NEW' })
    .step('exec.submit', 'Submit tasks 1 and 2', 'The loop runs three times in total. Three virtual threads, still only two carriers.')
  t.threadNote('carrier 1').threadNote('carrier 2')
    .call('vthread 0', { id: 0 }, 'carrier 1').call('vthread 1', { id: 1 }, 'carrier 2')
    .put('@v0', 'state', 'RUNNING').put('@v1', 'state', 'RUNNING')
    .step('Thread.sleep(100)', 'Mount on carriers', 'Virtual threads 0 and 1 are mounted: their frames now run on the carriers’ stacks. Thread 2 waits for a free carrier.')
  t.ret('carrier 1').put('@v0', 'state', 'PARKED (sleeping)').put('@v0', 'stack', '"saved on heap"')
    .call('vthread 2', { id: 2 }, 'carrier 1').put('@v2', 'state', 'RUNNING')
    .panel('Why this scales', ['blocking parks the virtual thread, not the carrier', 'its frames are copied to the heap', 'the carrier immediately runs someone else'])
    .step('Thread.sleep(100)', 'Sleep unmounts', 'sleep parks virtual thread 0. Its frames move to the heap, freeing carrier 1, which picks up thread 2 right away.', {
      question: 'How many carrier threads are busy while all three tasks are sleeping?',
      options: ['0', '1', '2', '3'],
      answer: 0,
      why: 'A sleeping virtual thread is unmounted and only takes heap memory. Carriers are free until a sleep ends.',
    })
  t.ret('carrier 2').ret('carrier 1').threadNote('carrier 1', 'idle').threadNote('carrier 2', 'idle')
    .put('@v1', 'state', 'PARKED (sleeping)').put('@v1', 'stack', '"saved on heap"')
    .put('@v2', 'state', 'PARKED (sleeping)').put('@v2', 'stack', '"saved on heap"')
    .step('Thread.sleep(100)', 'Everyone sleeps, carriers idle', 'All three are parked. The same two carriers could juggle a million sleeping virtual threads this way.')
  for (const v of ['@v1', '@v2']) t.put(v, 'state', 'TERMINATED').put(v, 'stack', null)
  t.put('@v0', 'state', 'RUNNING').put('@v0', 'stack', null)
  t.threadNote('carrier 1').threadNote('carrier 2', 'idle').call('vthread 0', { id: 0, returns: 0 }, 'carrier 1')
    .step('return id', 'Wake, remount, finish', 'When a sleep ends the thread is remounted on any free carrier, possibly a different one, and returns its id.')
  t.ret('carrier 1').threadNote('carrier 1', 'idle').put('@v0', 'state', 'TERMINATED').unpanel('Why this scales')
    .step('return id', 'All tasks done', 'Each virtual thread finishes and terminates.')
  t.unset('i').unset('id').out('all done').tone('@ex', 'garbage', 'closed')
    .step('IO.println("all done")', 'close() waits', 'Leaving the try block calls close(), which waits for every task. Then main prints.')
  return {
    id: 'virtual-threads', title: 'Virtual threads', track: 'Concurrency', level: 'Advanced', glyph: '≋',
    summary: 'Thousands of blocking tasks on a handful of carrier threads.',
    code: t.code, steps: t.steps,
    simplifies: 'Scheduling order is illustrative. Since JDK 24 (JEP 491) synchronized blocks no longer pin a virtual thread to its carrier. The default carrier count equals the number of CPU cores, not two.',
    reference: { label: 'Virtual threads (Java SE 25 core libraries guide)', url: 'https://docs.oracle.com/en/java/javase/25/core/virtual-threads.html' },
  }
}

function lambdas(): Lesson {
  const t = new Trace(`
    void main() {
        int base = 10;
        Function<Integer, Integer> add = x -> x + base;
        IO.println(add.apply(5));
        var makers = new ArrayList<Supplier<Integer>>();
        for (int i = 0; i < 3; i++) {
            int copy = i;
            makers.add(() -> copy);
        }
        IO.println(makers.get(2).get());
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'A lambda is an object that implements a one-method interface.')
  t.set('base', 10).step('int base = 10', 'A local variable', 'base lives in main’s frame.')
  t.alloc('@1', 'lambda (Function)', { base: 10 }, { note: 'captured copy' }).set('add', ref('@1'))
    .step('Function<Integer, Integer> add', 'Capture by value', 'The lambda object stores its own copy of base. That is why captured locals must be effectively final: the copy could never be kept in sync.')
  t.call('apply()', { this: ref('@1'), x: 5 }).set('returns', 15)
    .step('Function<Integer, Integer> add', 'Call the lambda', 'apply runs the lambda body with x = 5, reading base from the lambda’s captured copy.')
  t.ret().out('15').step('IO.println(add.apply(5))', 'Print 15', 'Same as calling any other method on an object.')
  t.alloc('@2', 'ArrayList', [], { note: 'empty' }).set('makers', ref('@2'))
    .step('var makers', 'A list of suppliers', 'Now capture inside a loop.')
  t.set('i', 0).set('copy', 0).alloc('@L0', 'lambda (Supplier)', { copy: 0 }).put('@2', 0, ref('@L0')).tone('@2', undefined, '')
    .panel('Why not capture i?', ['i changes (i++), so it is not effectively final', '() -> i would not compile', 'copy is a fresh variable each iteration'])
    .step('makers.add(() -> copy)', 'Capture a per-iteration copy', 'copy is a new variable in every iteration, so each lambda captures a different value.')
  t.set('i', 2).set('copy', 2).alloc('@L1', 'lambda (Supplier)', { copy: 1 }).alloc('@L2', 'lambda (Supplier)', { copy: 2 })
    .put('@2', 1, ref('@L1')).put('@2', 2, ref('@L2'))
    .step('makers.add(() -> copy)', 'Three lambdas, three values', 'After the loop there are three lambda objects holding 0, 1 and 2.', {
      question: 'What does the last line print?',
      options: ['2', '3', '0', 'It does not compile'],
      answer: 0,
      why: 'makers.get(2) is the third lambda, which captured copy = 2. Each iteration had its own copy variable.',
    })
  t.unset('i').unset('copy').unpanel('Why not capture i?').out('2')
    .step('IO.println(makers.get(2).get())', 'Print 2', 'The third lambda returns the value it captured.')
  return {
    id: 'lambdas', title: 'Lambdas & captured variables', track: 'Functional', level: 'Intermediate', glyph: 'λ',
    summary: 'What a lambda object holds, and why captures must be effectively final.',
    code: t.code, steps: t.steps,
    simplifies: 'The JVM creates lambda classes through invokedynamic; a non-capturing lambda may be a shared singleton. Integer boxing of x and the result is not drawn.',
    reference: { label: 'JLS 25 §15.27 Lambda expressions', url: 'https://docs.oracle.com/javase/specs/jls/se25/html/jls-15.html#jls-15.27' },
  }
}

function streams(): Lesson {
  const t = new Trace(`
    void main() {
        var names = List.of("ana", "bo", "cid", "dave");
        var first = names.stream()
            .filter(n -> n.length() > 2)
            .map(String::toUpperCase)
            .findFirst();
        IO.println(first.orElse("none"));
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'A stream describes a pipeline. Nothing runs until a terminal operation asks for a result.')
  t.alloc('@1', 'List (immutable)', ['"ana"', '"bo"', '"cid"', '"dave"']).set('names', ref('@1'))
    .step('var names', 'The source', 'Four names in an immutable list.')
  t.alloc('@s', 'Stream (source)', { from: ref('@1') }).alloc('@f', 'Stream (filter)', { upstream: ref('@s') }).alloc('@m', 'Stream (map)', { upstream: ref('@f') })
    .panel('Trace', ['(nothing has run yet)'])
    .step('.map(String::toUpperCase)', 'Build the pipeline lazily', 'stream(), filter and map only create stage objects linked together. No element has been looked at.', {
      question: 'How many names will filter test before findFirst finishes?',
      options: ['1', '2', '3', '4'],
      answer: 0,
      why: 'Streams process one element at a time through the whole pipeline. "ana" passes filter and map, findFirst gets its answer and stops.',
    })
  t.panel('Trace', ['filter("ana") → length 3 > 2 → true']).step('.filter(n -> n.length() > 2)', 'Pull the first element', 'findFirst pulls one element. "ana" goes through filter and passes.')
  t.panel('Trace', ['filter("ana") → true', 'map("ana") → "ANA"']).step('.map(String::toUpperCase)', 'Same element, next stage', 'The same element continues straight into map. Streams go element by element, not stage by stage.')
  t.alloc('@o', 'Optional', { value: '"ANA"' }).set('first', ref('@o'))
    .panel('Trace', ['filter("ana") → true', 'map("ana") → "ANA"', 'findFirst → Optional[ANA] · stop', '"bo", "cid", "dave": never touched'])
    .tone('@s', 'garbage').tone('@f', 'garbage').tone('@m', 'garbage')
    .step('.findFirst()', 'Short-circuit', 'findFirst has its answer, so the pipeline stops. The other three names are never filtered or mapped. The stream is used up.')
  t.out('ANA').panel('Java 24+', ['Stream.gather(...) adds custom intermediate steps', 'e.g. .gather(Gatherers.windowFixed(2)) → [ana, bo], [cid, dave]'])
    .step('IO.println(first.orElse("none"))', 'Print', 'orElse unwraps the Optional. Gatherers, final since Java 24, let you write your own lazy stages.')
  return {
    id: 'streams', title: 'Streams are lazy', track: 'Functional', level: 'Intermediate', glyph: '⟿',
    summary: 'Element-by-element processing and short-circuiting with findFirst.',
    code: t.code, steps: t.steps,
    simplifies: 'Pipeline stages are drawn as simple linked objects; the real implementation chains Sink objects and uses Spliterators. Strings are drawn inline.',
    reference: { label: 'java.util.stream (Java SE 25)', url: API + 'java/util/stream/package-summary.html' },
  }
}

function gc(): Lesson {
  const t = new Trace(`
    void main() {
        var kept = new byte[1024];
        var temp = new byte[1024];
        temp = null;
        // young collection #1 (model event)
        // young collection #2 (model event)
        kept = null;
        // mixed collection (model event)
    }
  `, { regions: [{ name: 'Eden', hint: 'new objects' }, { name: 'Survivor', hint: 'survived ≥ 1 GC' }, { name: 'Old', hint: 'long-lived' }] })
  t.call('main()').step('void main()', 'G1, the default collector', 'Java 25 uses G1 by default. It splits the heap into regions that play the role of Eden, Survivor or Old.')
  t.alloc('@1', 'byte[1024]', { age: 0 }, { region: 'Eden' }).set('kept', ref('@1'))
    .step('var kept', 'Allocate in Eden', 'New objects are allocated in Eden. kept is a GC root: anything reachable from it is live.')
  t.alloc('@2', 'byte[1024]', { age: 0 }, { region: 'Eden' }).set('temp', ref('@2'))
    .step('var temp', 'Another young object', 'Most objects die young. This one will too.')
  t.set('temp', null).tone('@2', 'garbage', 'unreachable')
    .step('temp = null', 'Drop a reference', 'Nothing refers to @2 any more. Its memory is not freed yet; it is simply garbage waiting for a collection.', {
      question: 'What will young collection #1 do with @1 and @2?',
      options: ['Copy @1 to Survivor and reclaim @2', 'Free @1 and keep @2', 'Copy both to Survivor', 'Move both to Old'],
      answer: 0,
      why: 'A young collection only copies live objects out of Eden. Garbage is never touched: the whole Eden region is reused afterwards.',
    })
  t.drop('@2').move('@1', 'Survivor').put('@1', 'age', 1)
    .step('// young collection #1', 'Young collection', 'G1 traces from the roots, copies the live @1 into a Survivor region and reclaims all of Eden in one go. Cost depends on live objects, not on garbage.')
  t.move('@1', 'Old').put('@1', 'age', 2).tone('@1', undefined, 'promoted')
    .step('// young collection #2', 'Promotion', '@1 survives again. Objects that keep surviving are promoted to an Old region, which is collected less often.')
  t.set('kept', null).tone('@1', 'garbage', 'unreachable')
    .step('kept = null', 'Old garbage', '@1 is now unreachable, but young collections ignore Old regions. It stays until a concurrent marking cycle notices.')
  t.drop('@1').panel('Other collectors', ['ZGC: -XX:+UseZGC, generational (the only mode since JDK 24), sub-millisecond pauses', 'Parallel: -XX:+UseParallelGC, max throughput', 'Serial: small heaps and containers'])
    .step('// mixed collection', 'Mixed collection', 'After marking, G1 runs a mixed collection that also evacuates Old regions with lots of garbage, reclaiming @1.')
  return {
    id: 'generational-gc', title: 'Generational GC (G1)', track: 'JVM internals', level: 'Advanced', glyph: '♻',
    summary: 'Eden, Survivor and Old regions, promotion, and why garbage is free to collect.',
    code: t.code, steps: t.steps,
    simplifies: 'Collections here are scripted events; real ones are triggered by allocation pressure. G1 is the default on server-class machines; with one CPU or under about 1.8 GB of memory the JVM picks Serial instead. G1’s tenuring threshold is adaptive (up to 15), not 2, and large arrays may be allocated directly as humongous objects.',
    reference: { label: 'G1 garbage collector (Java SE 25 GC tuning guide)', url: 'https://docs.oracle.com/en/java/javase/25/gctuning/garbage-first-g1-garbage-collector1.html' },
  }
}

export const concurrencyLessons = [race(), virtualThreads()]
export const functionalLessons = [lambdas(), streams()]
export const jvmLessons = [gc()]
