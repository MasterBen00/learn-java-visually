# Java, visually

**java.baniamin.com** · Interactive Java 25 lessons. Step through short programs and watch the stack, the heap and every reference change as each line runs, then predict what happens next.

## Lessons (20)

| Track | Lessons |
|---|---|
| Memory model | Values vs references · Stack & heap · Strings & the pool · Arrays & 2D arrays · Autoboxing & the Integer cache |
| Collections | ArrayList growth · LinkedList vs ArrayList · HashMap internals · equals() & hashCode() |
| Objects & types | Inheritance & dynamic dispatch · Records, sealed types & patterns |
| Methods & errors | Recursion & the call stack · Exceptions & stack unwinding |
| Functional | Lambdas & captured variables · Streams are lazy |
| Concurrency | Threads & a race condition · volatile & visibility · Deadlock · Virtual threads |
| JVM internals | Generational GC (G1) |

Code samples use Java 25 compact source files (`void main()`, `IO.println`). Each lesson states what its model simplifies and links the Java SE 25 reference.

## Features

- Animated runtime model: thread stacks, frames, heap regions (String pool, Integer cache, Eden/Survivor/Old), objects and arrays, with SVG arrows for every reference and a highlight on whatever the current line changed.
- Syntax-highlighted source with the current line, console output, and side panels for hashing, dispatch, pipelines and more.
- "Predict" quizzes at key steps; autoplay pauses until you answer.
- The race-condition lesson lets you schedule T1 and T2, then step through the same sequence using a plain, atomic, or synchronized counter. The original walkthrough and step links are still available.
- Playback: back/next, autoplay at 0.5×/1×/2×, scrubber, keyboard (`←` `→` `Space` `Home` `End`), deep links (`/lesson/hashmap?step=4`).
- Progress and the last lesson are remembered in the browser. Dark and light themes. Works offline after the first visit (service worker).

## Adding a lesson

Lessons are data, written with a small tracer in `src/lessons/engine.ts`:

```ts
const t = new Trace(`
  void main() {
      int[] a = {1, 2};
  }
`)
t.call('main()').step('void main()', 'Enter main', 'main gets a frame.')
t.alloc('@1', 'int[]', [1, 2]).set('a', ref('@1')).step('int[] a', 'Allocate', 'The array lives on the heap.')
```

`step()` snapshots the model and records what changed; a line can be given by number or by a unique substring. Add the lesson to a track file and to `src/lessons/index.ts`. `npm test` checks every lesson: lines in range, references point at existing objects, output never disappears, quizzes have valid answers.

## Run and deploy

Node 22.12+ (Node 24 recommended):

```sh
npm ci
npm run dev        # local dev server
npm test           # lesson integrity tests
npm run build      # type-check + production build into dist/
npm run deploy     # by hand; Cloudflare also publishes every push to main (Worker "learn-java-visually", java.baniamin.com)
```

Static assets on Cloudflare Workers with single-page-application fallback, so deep links work. Vue 3, Vue Router, TypeScript and Vite; fonts are self-hosted.

## Licence

The code is open source under the [MIT licence](LICENSE).
