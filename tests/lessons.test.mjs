import assert from 'node:assert/strict'
import { test } from 'node:test'
import { javaHash, bucketIndex, lessons } from '../src/lessons.ts'

test('the actual Java hash collides for Aa and BB', () => {
  assert.equal(javaHash('Aa'), 2112)
  assert.equal(javaHash('BB'), 2112)
  assert.equal(bucketIndex('Aa', 16), 0)
  assert.equal(bucketIndex('Ao', 16), 14)
})
test('all lesson states address a valid highlighted line', () => {
  for (const lesson of lessons) {
    assert.ok(lesson.steps.length >= 5)
    for (const step of lesson.steps) {
      assert.ok(step.line >= 1 && step.line <= lesson.code.length)
      assert.ok(step.groups.every(group => group.items.length))
    }
  }
})

