import test from 'node:test'
import assert from 'node:assert/strict'
import { checkQualificationFiles, validReview } from './verification-utils.js'

const file = (name, size) => ({ name, size })

test('qualification evidence requires at least one file', () => {
  assert.match(checkQualificationFiles([], 0), /at least one/)
})

test('qualification upload accepts supported file types and count', () => {
  assert.equal(checkQualificationFiles([file('diploma.PDF', 500)], 1), '')
  assert.equal(checkQualificationFiles([file('proof.jpeg', 320), file('card.png', 210)], 1), '')
})

test('qualification upload rejects excessive count, size and unsupported extension', () => {
  assert.match(checkQualificationFiles([file('a.pdf', 1), file('b.pdf', 1)], 2), /no more than three/)
  assert.match(checkQualificationFiles([file('large.pdf', 10 * 1024 * 1024 + 1)], 0), /10 MB/)
  assert.match(checkQualificationFiles([file('empty.pdf', 0)], 0), /10 MB/)
  assert.match(checkQualificationFiles([file('script.html', 200)], 0), /Only PDF/)
})

test('review forms require explicit scopes or a rejection reason', () => {
  assert.match(validReview('verified', [], ''), /at least one/)
  assert.equal(validReview('verified', [{ subject_id: 1, school_level: 'primary' }], ''), '')
  assert.match(validReview('changes_requested', [], ' '), /provide a reason/)
  assert.equal(validReview('changes_requested', [], 'Nachweis fehlt'), '')
  assert.equal(validReview('rejected', [], 'Nicht ausreichend'), '')
})
