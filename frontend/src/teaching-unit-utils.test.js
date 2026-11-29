import test from 'node:test'
import assert from 'node:assert/strict'
import { localISODate, validateTeachingUnitGroup, hasVerifiedLessonScope, summarizeUnitStatuses, teachingUnitStatusLabel } from './teaching-unit-utils.js'

const future = '2099-12-01'
const a = () => ({
  date: future, grade_level: '3a', subject_id: '1',
  start_time: '08:00', end_time: '08:45', note: '',
})

test('local date helper produces YYYY-MM-DD regardless of locale', () => {
  assert.equal(localISODate(new Date(2026, 0, 5)), '2026-01-05')
})

test('lesson group accepts non-overlapping lessons in one class', () => {
  const first = a()
  const second = { ...a(), start_time: '08:45', end_time: '09:30' }
  assert.equal(validateTeachingUnitGroup('Morning lesson group', [first, second]), '')
})

test('lesson group rejects overlapping class lessons', () => {
  const second = { ...a(), start_time: '08:30', end_time: '09:15' }
  assert.match(validateTeachingUnitGroup('Morning lesson group', [a(), second]), /überschneidet/)
})

test('lesson group rejects empty title and empty lessons', () => {
  assert.match(validateTeachingUnitGroup('', [a()]), /Bezeichnung/)
  assert.match(validateTeachingUnitGroup('Demo', []), /zwischen 1 und 20/)
})

test('lesson group rejects missing required lesson fields and reversed time', () => {
  assert.match(validateTeachingUnitGroup('Demo', [{ ...a(), date: '' }]), /Pflichtfelder/)
  assert.match(validateTeachingUnitGroup('Demo', [{ ...a(), end_time: '07:00' }]), /Endzeit/)
})

test('lesson group permits simultaneous teaching of different classes', () => {
  assert.equal(validateTeachingUnitGroup('Demo', [
    a(), { ...a(), grade_level: '4b' },
  ]), '')
})


test('partial applications: only explicitly verified subject and school level are selectable', () => {
  const scopes = [{ subject_id: 3, school_level: 'primary' }]
  assert.equal(hasVerifiedLessonScope({ grade_level: '3a', subject_id: 3 }, scopes), true)
  assert.equal(hasVerifiedLessonScope({ grade_level: 'KG1', subject_id: 3 }, scopes), false)
  assert.equal(hasVerifiedLessonScope({ grade_level: '3a', subject_id: 2 }, scopes), false)
  assert.equal(hasVerifiedLessonScope({ grade_level: '3a', subject_id: 3 }, []), false)
})


test('group placement summary distinguishes filled, open and closed lessons', () => {
  const units = [
    { status: 'filled' }, { status: 'open' }, { status: 'closed' },
  ]
  assert.deepEqual(summarizeUnitStatuses(units), {
    total: 3, filled: 1, open: 1, closed: 1,
  })
  assert.deepEqual(summarizeUnitStatuses([]), {
    total: 0, filled: 0, open: 0, closed: 0,
  })
})

test('lesson status captions use understandable German labels', () => {
  assert.equal(teachingUnitStatusLabel('filled'), 'Besetzt')
  assert.equal(teachingUnitStatusLabel('open'), 'Offen')
  assert.equal(teachingUnitStatusLabel('closed'), 'Geschlossen')
})
