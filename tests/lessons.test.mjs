import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'vue'
import { javaHash, bucketIndex, isRef } from '../src/lessons/engine.ts'
import { lessons, tracks } from '../src/lessons/index.ts'

test('malformed saved progress recovers and accepts new lesson visits', async (t) => {
  const saved = new Map([
    ['ljv:done', 'null'],
    ['ljv:last', JSON.stringify({ id: 'race-condition', step: { old: 2 } })],
  ])
  for (const [name, value] of Object.entries({
    localStorage: { getItem: key => saved.get(key), setItem: (key, item) => saved.set(key, item) },
    document: { documentElement: { dataset: {} } },
  })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    })
  }

  const progress = await import('../src/progress.ts')
  assert.deepEqual(progress.completed.value, [])
  assert.equal(progress.lastVisited.value, null)
  progress.markDone('race-condition')
  progress.remember('race-condition', 2)
  assert.deepEqual(JSON.parse(saved.get('ljv:done')), ['race-condition'])
  assert.deepEqual(JSON.parse(saved.get('ljv:last')), { id: 'race-condition', step: 2 })
})

test('Java String.hashCode is reproduced exactly', () => {
  assert.equal(javaHash('Aa'), 2112)
  assert.equal(javaHash('BB'), 2112)
  assert.equal(javaHash('hello'), 99162322)
  assert.equal(bucketIndex(javaHash('Aa'), 16), 0)
  assert.equal(bucketIndex(javaHash('Ao'), 16), 14)
})

test('there is a real curriculum', () => {
  assert.ok(lessons.length >= 15, `only ${lessons.length} lessons`)
  const ids = new Set(lessons.map(lesson => lesson.id))
  assert.equal(ids.size, lessons.length, 'lesson ids are unique')
  for (const lesson of lessons) {
    assert.match(lesson.id, /^[a-z0-9-]+$/)
    assert.ok(tracks.some(track => track.name === lesson.track), `${lesson.id}: unknown track`)
    assert.match(lesson.reference.url, /^https:\/\//)
    assert.ok(lesson.simplifies.length > 40, `${lesson.id}: explain the simplifications`)
  }
  for (const track of tracks) assert.ok(lessons.some(lesson => lesson.track === track.name), `${track.name} is empty`)
})

test('lessons target Java 25, not older JDK docs', () => {
  for (const lesson of lessons) {
    assert.doesNotMatch(lesson.reference.url, /se(8|11|17|21)\b|javase\/(8|11|17|21)\//, lesson.id)
  }
})

for (const lesson of lessons) {
  test(`${lesson.id}: every step is consistent`, () => {
    assert.ok(lesson.steps.length >= 6, 'at least six steps')
    assert.ok(lesson.steps.some(step => step.quiz), 'has a prediction quiz')
    let printed = 0
    for (const [index, step] of lesson.steps.entries()) {
      const where = `step ${index + 1} (${step.title})`
      assert.ok(step.line >= 1 && step.line <= lesson.code.length, `${where}: line in range`)
      assert.ok(lesson.code[step.line - 1].trim(), `${where}: highlights a non-empty line`)
      assert.ok(step.text.length > 20, `${where}: has an explanation`)

      const ids = new Set(step.scene.regions.flatMap(region => region.objs.map(obj => obj.id)))
      const cells = [
        ...step.scene.stacks.flatMap(stack => stack.frames.flatMap(frame => frame.vars)),
        ...step.scene.regions.flatMap(region => region.objs.flatMap(obj => obj.cells)),
      ]
      for (const cell of cells) {
        if (isRef(cell.value)) assert.ok(ids.has(cell.value.ref), `${where}: ${cell.name} points at missing ${cell.value.ref}`)
      }

      assert.ok(step.scene.output.length >= printed, `${where}: console output never disappears`)
      printed = step.scene.output.length

      if (step.quiz) {
        const { options, answer, why } = step.quiz
        assert.ok(options.length >= 2 && options.length <= 4, `${where}: 2–4 options`)
        assert.equal(new Set(options).size, options.length, `${where}: options are distinct`)
        assert.ok(answer >= 0 && answer < options.length, `${where}: answer index valid`)
        assert.ok(why.length > 20, `${where}: quiz explains the answer`)
      }
    }
    assert.ok(lesson.steps.at(-1).scene.output.length > 0 || lesson.id === 'generational-gc', 'ends with visible output')
  })
}

test('the deadlock closes a circular wait, and one lock order avoids it', () => {
  const { steps } = lessons.find(item => item.id === 'deadlock')
  const cells = (step, id) => Object.fromEntries(
    step.scene.regions.flatMap(region => region.objs).find(obj => obj.id === id).cells.map(cell => [cell.name, cell.value]))
  const stuck = steps.find(step => step.title.includes('deadlock'))
  assert.deepEqual(cells(stuck, '@a'), { owner: 'T1', waiting: 'T2' })
  assert.deepEqual(cells(stuck, '@b'), { owner: 'T2', waiting: 'T1' })
  assert.deepEqual(stuck.scene.stacks.filter(stack => stack.state === 'blocked').map(stack => stack.thread), ['T1', 'T2'])
  assert.deepEqual(steps.at(-1).scene.output, ['stuck: true', 'done', 'done', 'no deadlock'])
  assert.equal(cells(steps.at(-1), '@c').owner, 'none')
})

test('the volatile lesson presents a stale read as allowed, not certain', () => {
  const lesson = lessons.find(item => item.id === 'volatile-visibility')
  assert.match(lesson.simplifies, /only allows a stale read/)
  const [visibility, atomicity] = lesson.steps.filter(step => step.quiz).map(step => step.quiz)
  assert.equal(visibility.options[visibility.answer], 'It may stop, or it may keep looping')
  assert.equal(atomicity.options[atomicity.answer], '1 or 2')
})

test('quiz answers match what the program prints next', () => {
  const checks = {
    'values-and-references': '5 6 9',
    'stack-and-heap': '8',
    'arrays': '7 2',
    'hashmap': '3 20',
    'linkedlist': '[a, b, c] b',
    'records-patterns': '4.0',
    'race-condition': '1',
    'lambdas': '2',
  }
  for (const [id, text] of Object.entries(checks)) {
    const lesson = lessons.find(item => item.id === id)
    const step = lesson.steps.findIndex(item => item.quiz)
    const quiz = lesson.steps[step].quiz
    assert.ok(lesson.steps.at(-1).scene.output.includes(text), `${id} prints ${text}`)
    assert.ok(quiz.options[quiz.answer].startsWith(text), `${id}: answer is ${text}`)
  }
})
