import assert from 'node:assert/strict'
import { test } from 'node:test'
import { raceReplay } from '../src/lessons/race.ts'

const alternating = ['T1', 'T2', 'T1', 'T2', 'T1', 'T2']
const output = trace => trace.steps.at(-1).scene.output

test('a plain counter loses one update when both threads read before either writes', () => {
  const trace = raceReplay(alternating, 'plain')
  assert.deepEqual(trace.steps.map(step => step.title), [
    'Both threads are ready', 'T1 reads 0', 'T2 reads 0', 'T1 adds 1', 'T2 adds 1', 'T1 writes 1', 'T2 writes 1',
  ])
  assert.deepEqual(output(trace), ['1'])
  assert.deepEqual(trace.steps[5].scene.output, [])
})

test('a serial plain schedule completes both increments', () => {
  const trace = raceReplay(['T2', 'T2', 'T2', 'T1', 'T1', 'T1'], 'plain')
  assert.equal(trace.steps[4].title, 'T1 reads 1')
  assert.deepEqual(output(trace), ['2'])
})

test('the same atomic replay increments once per thread and retains every recorded turn', () => {
  const trace = raceReplay(alternating, 'atomic')
  assert.deepEqual(trace.steps.map(step => step.title), [
    'Both threads are ready', 'T1 increments to 1', 'T2 increments to 2',
    'T1 is finished', 'T2 is finished', 'T1 is finished', 'T2 is finished',
  ])
  assert.deepEqual(trace.steps[1].scene.output, [])
  assert.deepEqual(trace.steps[2].scene.output, ['2'])
  assert.deepEqual(output(trace), ['2'])
  assert.match(trace.code.join('\n'), /c\.incrementAndGet\(\)/)
})

test('partial schedules and multiple replays start from fresh state', () => {
  const trace = raceReplay(['T2', 'T2'], 'plain')
  assert.deepEqual(output(trace), [])
  assert.equal(trace.steps[2].scene.stacks.find(stack => stack.thread === 'T2').frames[0].vars.at(-1).value, 1)
  assert.deepEqual(raceReplay([], 'atomic').steps[0].scene.output, [])
  assert.deepEqual(output(raceReplay(alternating, 'plain')), ['1'])
})

test('synchronized replay holds the counter monitor for the entire increment', () => {
  const trace = raceReplay(alternating, 'synchronized')
  assert.equal(trace.steps.length, alternating.length + 1)
  assert.match(trace.code.join('\n'), /synchronized \(c\) \{ c\.count\+\+; \}/)
  assert.equal(trace.steps[1].title, 'T1 increments under lock to 1')
  assert.equal(trace.steps[3].title, 'T1 is finished')
  assert.deepEqual(output(trace), ['2'])
})
