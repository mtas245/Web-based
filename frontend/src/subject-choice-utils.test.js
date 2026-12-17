import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleSubjectGroups, countSelectedSubjects } from './subject-choice-utils.js'

const subjects = [
  { id: 1, name: 'Mathematics', level: 'primary' },
  { id: 2, name: 'Deutsch', level: 'primary' },
  { id: 3, name: 'Free Play', level: 'kg' },
  { id: 4, name: 'Crafts', level: 'kg' },
]

test('subject selection groups primary and kindergarten without changing IDs', () => {
  const groups = visibleSubjectGroups(subjects)
  assert.deepEqual(groups.map((g) => g.title), ['Primary School', 'Kindergarten'])
  assert.deepEqual(groups.map((g) => g.subjects.map((s) => s.id)), [[1, 2], [3, 4]])
})

test('case insensitive subject searching retains the subject level', () => {
  const groups = visibleSubjectGroups(subjects, ' math ')
  assert.equal(groups.length, 1)
  assert.equal(groups[0].id, 'primary')
  assert.deepEqual(groups[0].subjects.map((s) => s.id), [1])
  assert.deepEqual(visibleSubjectGroups(subjects, 'NO MATCH'), [])
})

test('selection count matches only known subject and level pairs', () => {
  assert.equal(countSelectedSubjects(subjects, ['1:primary', '3:kg']), 2)
  assert.equal(countSelectedSubjects(subjects, ['1:kg', '999:primary']), 0)
  assert.equal(countSelectedSubjects([], []), 0)
})

test('searching never mutates the original subject catalog', () => {
  const original = JSON.stringify(subjects)
  visibleSubjectGroups(subjects, 'Crafts')
  assert.equal(JSON.stringify(subjects), original)
})
