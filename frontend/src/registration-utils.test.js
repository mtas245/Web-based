import test from 'node:test'
import assert from 'node:assert/strict'
import { REGISTRATION_STEPS, checkRegistrationStep } from './registration-utils.js'

const data = () => ({
  full_name: 'Demo Teacher', email: 'teacher@example.test', phone: '0791234567',
  password: 'Password123!', confirm: 'Password123!',
  teacher_type: 'qualified_teacher', institution: 'PH Demo',
  program_name: 'Diplom Primarstufe', study_semester: '',
  years_experience: '2', subject_ids: [1],
  documents: [{ name: 'demo.pdf', size: 2048 }],
})

test('wizard shows all five registration stages', () => {
  assert.deepEqual(REGISTRATION_STEPS, [
    'Konto', 'Ausbildung', 'Nachweise', 'Unterrichtsprofil', 'Überprüfung',
  ])
})

test('complete registration validates on each step', () => {
  const example = data()
  for (let step = 0; step < 5; step++) {
    assert.equal(checkRegistrationStep(step, example), '')
  }
})

test('account validation rejects mismatched passwords', () => {
  const example = data()
  example.confirm = 'Different123!'
  assert.match(checkRegistrationStep(0, example), /Passwörter/)
})

test('education validation checks student semester', () => {
  const example = data()
  example.teacher_type = 'student'
  assert.match(checkRegistrationStep(1, example), /Studiensemester/)
  example.study_semester = '3'
  assert.equal(checkRegistrationStep(1, example), '')
})

test('evidence validation enforces extensions, limit and size', () => {
  const example = data()
  example.documents = [{ name: 'test.exe', size: 200 }]
  assert.match(checkRegistrationStep(2, example), /PDF/)
  example.documents = [{ name: 'diploma.pdf', size: 10 * 1024 * 1024 + 1 }]
  assert.match(checkRegistrationStep(2, example), /10 MB/)
  example.documents = []
  assert.match(checkRegistrationStep(2, example), /ein bis drei/)
})

test('teaching preferences require selected subjects and plausible experience', () => {
  const example = data()
  example.subject_ids = []
  assert.match(checkRegistrationStep(3, example), /mindestens ein/)
  example.subject_ids = [1]
  example.years_experience = '-1'
  assert.match(checkRegistrationStep(3, example), /Erfahrungsjahre/)
})
