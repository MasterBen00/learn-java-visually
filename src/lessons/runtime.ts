import { Trace, ref } from './engine.ts'
import type { Lesson } from './engine.ts'
import { raceSource } from './race.ts'

const API = 'https://docs.oracle.com/en/java/javase/25/docs/api/java.base/'

function race(): Lesson {
  const t = new Trace(raceSource('plain'), { threads: ['main', 'T1', 'T2'] })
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
  t.out('1').panel('Fixes', ['AtomicInteger.incrementAndGet(): one atomic increment', 'synchronized (lock) { count++; }', 'or avoid shared mutable state'])
    .unpanel('count++ is really three steps')
    .step('IO.println(c.count)', 'One increment is lost', 'join() waits for both threads. This interleaving prints 1 because both threads read 0 before either writes.')
  return {
    id: 'race-condition', title: 'Threads & a race condition', track: 'Concurrency', level: 'Advanced', glyph: '⇉',
    summary: 'Two threads, one counter, and the lost update hiding inside count++.',
    code: t.code, steps: t.steps,
    simplifies: 'This model shows one possible interleaving and treats each read as seeing the latest write. The Java memory model gives unsynchronized code weaker visibility guarantees. Thread objects are shown as stacks.',
    reference: { label: 'JLS 25 §17.4 Memory model', url: 'https://docs.oracle.com/javase/specs/jls/se25/html/jls-17.html#jls-17.4' },
  }
}

function volatileVisibility(): Lesson {
  const t = new Trace(`
    class Flags {
        boolean plain;
        volatile boolean safe;
    }

    void main() throws InterruptedException {
        var f = new Flags();
        var t1 = Thread.ofPlatform().daemon().start(() -> {
            while (!f.plain) { }
        });
        var t2 = Thread.ofPlatform().daemon().start(() -> {
            while (!f.safe) { }
            IO.println("T2 stopped");
        });
        f.plain = true;
        f.safe = true;
        t2.join();
        t1.join(1000);
        IO.println("T1 alive: " + t1.isAlive());
    }
  `, { threads: ['main', 'T1', 'T2'] })
  t.threadNote('T1', 'not started').threadNote('T2', 'not started')
  t.call('main()').alloc('@1', 'Flags', { plain: false, safe: false }, { note: 'shared' }).set('f', ref('@1'))
    .step('var f = new Flags()', 'Two stop flags', 'Both flags start as false. The only difference is that safe is declared volatile.')
  t.threadNote('T1').call('run()', { f: ref('@1'), 'plain read': false }, 'T1').set('t1', 'Thread[T1]')
    .step('while (!f.plain)', 'T1 watches the plain flag', 'T1 loops until it reads plain as true. Nothing in the loop synchronizes with another thread.')
  t.threadNote('T2').call('run()', { f: ref('@1'), 'safe read': false }, 'T2').set('t2', 'Thread[T2]')
    .step('while (!f.safe)', 'T2 watches the volatile flag', 'T2 runs the same kind of loop, but every check is a volatile read.')
  t.put('@1', 'plain', true)
    .step('f.plain = true', 'main sets the plain flag', 'main writes true. There is no happens-before relationship between this write and T1’s reads.', {
      question: 'What does Java guarantee about T1 now?',
      options: ['It may stop, or it may keep looping', 'It stops on its next check', 'It always loops forever', 'It throws an exception'],
      answer: 0,
      why: 'Without a happens-before relationship, the memory model permits T1 to keep seeing false. It does not require that: T1 may also see true and stop.',
    })
  t.set('plain read', false, 'T1').panel('Why a stale read is allowed', ['no happens-before from the write to the read', 'the JIT may read plain once and reuse the value', 'allowed, not certain: another run may stop'])
    .step('while (!f.plain)', 'T1 may still see false', 'In this run T1 keeps using the old value. That is a permitted result, not a certain one. The same code may appear to work on another machine or run.')
  t.put('@1', 'safe', true)
    .step('f.safe = true', 'main sets the volatile flag', 'A volatile write happens-before every later volatile read of the same field.')
  t.set('safe read', true, 'T2').unpanel('Why a stale read is allowed')
    .panel('What volatile guarantees', ['later reads of safe see true', 'writes main made before it are visible too'])
    .step('while (!f.safe)', 'T2 sees true', 'T2’s next check reads true and the loop ends. If T2 read plain now, it would also have to see true, because main wrote it before safe.')
  t.ret('T2').threadNote('T2', 'finished').out('T2 stopped')
    .step('IO.println("T2 stopped")', 'T2 stops', 'T2 leaves the loop, prints and finishes. main’s t2.join() returns.')
  t.unpanel('What volatile guarantees')
    .panel('volatile int n; n++ in two threads', ['A reads 0', 'B reads 0', 'A writes 1', 'B writes 1 → one update lost'])
    .step('volatile boolean safe', 'volatile is not atomic', 'volatile suits a flag that is simply set. It does not make count++ atomic: that is still a read, an add and a write, and two threads can interleave. Use AtomicInteger or a lock for counters.', {
      question: 'Two threads each run n++ once on a volatile int that starts at 0. What can n be afterwards?',
      options: ['1 or 2', 'Always 2', 'Always 1', '0, 1 or 2'],
      answer: 0,
      why: 'Both threads can read 0 before either writes, giving 1. If one finishes before the other reads, the result is 2.',
    })
  t.out('T1 alive: true')
    .step('IO.println("T1 alive: "', 'T1 is still looping in this run', 'main waits up to a second for T1, then reports. This run prints true; false is also allowed. T1 is a daemon thread, so the JVM can still exit.')
  return {
    id: 'volatile-visibility', title: 'volatile & visibility', track: 'Concurrency', level: 'Advanced', glyph: '◉',
    summary: 'A stop flag another thread may never see, and what volatile does and does not fix.',
    code: t.code, steps: t.steps,
    simplifies: 'This is one permitted run. Without volatile the memory model only allows a stale read; it does not require one. The heap shows the latest write, while “plain read” and “safe read” show what each thread’s last check returned. They are not Java variables. Real CPUs and JIT compilers reach these results in different ways.',
    reference: { label: 'JLS 25 §8.3.1.4 volatile fields', url: 'https://docs.oracle.com/javase/specs/jls/se25/html/jls-8.html#jls-8.3.1.4' },
  }
}

function deadlock(): Lesson {
  const t = new Trace(`
    void useBoth(Object first, Object second) {
        synchronized (first) {
            synchronized (second) {
                IO.println("done");
            }
        }
    }

    Thread start(Runnable task) {
        return Thread.ofPlatform().daemon().start(task);
    }

    void main() throws InterruptedException {
        var a = new Object();
        var b = new Object();
        var t1 = start(() -> useBoth(a, b));
        var t2 = start(() -> useBoth(b, a));
        t1.join(1000);
        t2.join(1000);
        IO.println("stuck: " + (t1.isAlive() && t2.isAlive()));

        var c = new Object();
        var d = new Object();
        var t3 = start(() -> useBoth(c, d));
        var t4 = start(() -> useBoth(c, d));
        t3.join();
        t4.join();
        IO.println("no deadlock");
    }
  `, { threads: ['main', 'T1', 'T2', 'T3', 'T4'] })
  for (const thread of ['T1', 'T2', 'T3', 'T4']) t.threadNote(thread, 'not started')
  const lock = (id: string) => t.alloc(id, 'Object', { owner: 'none' }, { note: 'used as a lock' })
  t.call('main()')
  lock('@a').set('a', ref('@a'))
  lock('@b').set('b', ref('@b'))
    .step('var b = new Object()', 'Two locks', 'Every Java object has a monitor that synchronized can lock. Only one thread can own a monitor at a time.')
  t.threadNote('T1').call('useBoth()', { first: ref('@a'), second: ref('@b') }, 'T1').set('t1', 'Thread[T1]')
    .step('var t1', 'T1 will lock a, then b', 'For T1, first is a and second is b.')
  t.threadNote('T2').call('useBoth()', { first: ref('@b'), second: ref('@a') }, 'T2').set('t2', 'Thread[T2]')
    .step('var t2', 'T2 will lock b, then a', 'T2 calls the same method with the arguments swapped, so it takes the locks in the opposite order.')
  t.put('@a', 'owner', 'T1')
    .step('synchronized (first)', 'T1 locks a', 'a is free, so T1 becomes its owner.')
  t.put('@b', 'owner', 'T2')
    .step('synchronized (first)', 'T2 locks b', 'Before T1 takes its second lock, T2 runs and locks b.', {
      question: 'T1 now needs b and T2 needs a. What happens?',
      options: ['Both wait forever', 'T1 takes b from T2', 'Java detects it and throws an exception', 'Both print done'],
      answer: 0,
      why: 'Each thread keeps the lock it has while waiting for the other. A synchronized wait has no timeout, and Java does not break deadlocks for you.',
    })
  t.put('@b', 'waiting', 'T1').threadState('T1', 'blocked')
    .step('synchronized (second)', 'T1 waits for b', 'b belongs to T2, so T1 blocks. It still owns a.')
  t.put('@a', 'waiting', 'T2').threadState('T2', 'blocked')
    .panel('Circular wait', ['T1 owns a, waits for b', 'T2 owns b, waits for a', 'neither can continue'])
    .step('synchronized (second)', 'T2 waits for a: deadlock', 'T2 blocks too, and the circle is closed. A thread dump (jcmd <pid> Thread.print) reports this kind of deadlock.')
  t.out('stuck: true')
    .step('IO.println("stuck: "', 'main gives up waiting', 'join(1000) returns after about a second even though the threads are still alive. They are daemon threads, so they will not keep the JVM running.')
  lock('@c').set('c', ref('@c'))
  lock('@d').set('d', ref('@d'))
    .unpanel('Circular wait').panel('The fix: one lock order', ['every thread locks c before d', 'a circular wait cannot form'])
    .step('var d = new Object()', 'Try again with new locks', 'a and b are still held, so the second half uses c and d.')
  t.threadNote('T3').call('useBoth()', { first: ref('@c'), second: ref('@d') }, 'T3').set('t3', 'Thread[T3]')
    .threadNote('T4').call('useBoth()', { first: ref('@c'), second: ref('@d') }, 'T4').set('t4', 'Thread[T4]')
    .step('var t4', 'Same order in both threads', 'T3 and T4 both lock c first and d second.')
  t.put('@c', 'owner', 'T3').put('@c', 'waiting', 'T4').threadState('T4', 'blocked')
    .step('synchronized (first)', 'T4 waits before holding anything', 'T3 gets c. T4 blocks on c without owning d, so it cannot get in T3’s way.')
  t.put('@d', 'owner', 'T3').out('done')
    .step('IO.println("done")', 'T3 gets both locks', 'd is free, so T3 takes it and does its work.')
  t.put('@d', 'owner', 'none').put('@c', 'owner', 'T4').put('@c', 'waiting', 'none').threadState('T4')
    .ret('T3').threadNote('T3', 'finished')
    .step('synchronized (first)', 'T3 releases, T4 continues', 'Leaving each synchronized block releases its lock. T4 can now own c.')
  t.put('@c', 'owner', 'none').ret('T4').threadNote('T4', 'finished').out('done')
    .step('IO.println("done")', 'T4 finishes too', 'T4 locks d, prints and releases both locks. Waiting was short because there was no circle.')
  t.out('no deadlock').panel('In real code', ['pick one global order, such as by account id', 'hold as few locks as possible', 'or use ReentrantLock.tryLock with a timeout'])
    .step('IO.println("no deadlock")', 'Consistent order fixes it', 'Both joins return. With one agreed order for these locks, this deadlock cannot happen, whatever the scheduler does.')
  return {
    id: 'deadlock', title: 'Deadlock', track: 'Concurrency', level: 'Advanced', glyph: '⊗',
    summary: 'Two threads, two locks, opposite order. Then the fix: always lock in the same order.',
    code: t.code, steps: t.steps,
    simplifies: 'This is one possible interleaving. If one thread gets both locks before the other starts, the first pair finishes too and the program prints “stuck: false”. That is common in a program this short. “owner” and “waiting” show monitor state kept by the JVM, not fields of Object. Lambda objects and the start() frame are not drawn.',
    reference: { label: 'JLS 25 §17.1 Synchronization', url: 'https://docs.oracle.com/javase/specs/jls/se25/html/jls-17.html#jls-17.1' },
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

export const concurrencyLessons = [race(), volatileVisibility(), deadlock(), virtualThreads()]
export const functionalLessons = [lambdas(), streams()]
export const jvmLessons = [gc()]
