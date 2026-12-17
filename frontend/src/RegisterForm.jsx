import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import { REGISTRATION_STEPS, checkRegistrationStep } from './registration-utils'
import SubjectChoiceGrid from './SubjectChoiceGrid'
import './onboarding.css'

const INITIAL = {
  full_name: '', email: '', phone: '', password: '', confirm: '',
  teacher_type: 'qualified_teacher', institution: '', program_name: '',
  study_semester: '', years_experience: '0', teaching_notes: '',
  documents: [], subject_ids: [],
}

export default function RegisterForm({ onBack }) {
  const [step, setStep] = useState(0)
  const [data, setData] = useState(INITIAL)
  const [subjects, setSubjects] = useState([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [finished, setFinished] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)

  useEffect(() => {
    let active = true
    apiRequest('/auth/registration-subjects')
      .then((items) => { if (active) setSubjects(items) })
      .catch((err) => { if (active) setCatalogError(err.message) })
      .finally(() => { if (active) setCatalogLoading(false) })
    return () => { active = false }
  }, [])

  function update(name, value) {
    setData((previous) => ({ ...previous, [name]: value }))
    setError('')
  }

  function toggleSubject(id) {
    setData((previous) => ({
      ...previous,
      subject_ids: previous.subject_ids.includes(id)
        ? previous.subject_ids.filter((entry) => entry !== id)
        : [...previous.subject_ids, id],
    }))
    setError('')
  }

  function moveNext(event) {
    event.preventDefault()
    const issue = checkRegistrationStep(step, data)
    if (issue) { setError(issue); return }
    setError('')
    setStep((previous) => Math.min(previous + 1, REGISTRATION_STEPS.length - 1))
  }

  async function submit(event) {
    event.preventDefault()
    for (let i = 0; i < REGISTRATION_STEPS.length - 1; i++) {
      const issue = checkRegistrationStep(i, data)
      if (issue) { setStep(i); setError(issue); return }
    }
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const body = new FormData()
      for (const name of ['full_name', 'email', 'phone', 'password', 'teacher_type',
        'institution', 'program_name', 'years_experience', 'teaching_notes']) {
        body.set(name, name === 'password' ? data[name] : String(data[name]).trim())
      }
      if (data.teacher_type === 'student') body.set('study_semester', data.study_semester)
      body.set('subjects', data.subject_ids.join(','))
      data.documents.forEach((file) => body.append('documents', file))
      const response = await apiRequest('/auth/register-guided', { method: 'POST', body })
      if (response.is_approved !== false) throw new Error('Unexpected status after registration.')
      setData(INITIAL) // Do not retain password or document references after success.
      setFinished(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const educationName = data.teacher_type === 'student' ? 'Student teacher' : 'Qualified teacher'
  const selectedSubjects = subjects.filter((subject) => data.subject_ids.includes(subject.id))

  if (finished) return <section className="onboarding-success" role="status">
    <span className="pill">Registration submitted</span>
    <span className="onboarding-success-check" aria-hidden="true">✓</span>
    <h2>Your registration has been submitted.</h2>
    <p>Your account has been created. Your documents and education details have been submitted for verification.</p>
    <p className="muted">You can now sign in and track your verification status. Applications become available once your qualifications have been approved.</p>
    <button className="primary full" type="button" onClick={onBack}>Sign in →</button>
  </section>

  return <div className="onboarding-wizard">
    <div className="onboarding-head">
      <span className="eyebrow dark">EDUSUB · SUBSTITUTE TEACHER REGISTRATION</span>
      <h2>Create your profile</h2>
      <p className="muted">Complete five steps to submit your qualifications for review. Please use fictional details and test files in this local demo.</p>
    </div>
    <nav aria-label="Registration steps" className="onboarding-progress">
      {REGISTRATION_STEPS.map((name, index) => <div key={name}
        className={'onboarding-progress-item ' + (index === step ? 'current' : index < step ? 'completed' : '')}
        aria-current={index === step ? 'step' : undefined}>
        <span className="onboarding-step-number">{index < step ? '✓' : index + 1}</span>
        <span>{name}</span>
      </div>)}
    </nav>
    <p className="onboarding-step-caption">Step {step + 1} of {REGISTRATION_STEPS.length} · {REGISTRATION_STEPS[step]}</p>

    <form onSubmit={step === 4 ? submit : moveNext} className="stack onboarding-form" noValidate>
      {step === 0 && <div className="onboarding-panel">
        <h3>Account details</h3>
        <label>Full name<input autoComplete="name" maxLength="160" value={data.full_name} onChange={(e) => update('full_name', e.target.value)} required /></label>
        <label>Email address<input type="email" autoComplete="email" value={data.email} onChange={(e) => update('email', e.target.value)} required /></label>
        <label>Phone number<input type="tel" autoComplete="tel" value={data.phone} onChange={(e) => update('phone', e.target.value)} required /></label>
        <label>Password (at least 8 characters)
          <span className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={data.password} onChange={(e) => update('password', e.target.value)} required minLength="8" />
            <button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <label>Confirm password
          <span className="password-field"><input type={showConfirmation ? 'text' : 'password'} autoComplete="new-password" value={data.confirm} onChange={(e) => update('confirm', e.target.value)} required minLength="8" />
            <button type="button" className="password-toggle" aria-label={showConfirmation ? 'Hide confirmation password' : 'Show confirmation password'} aria-pressed={showConfirmation} onClick={() => setShowConfirmation((value) => !value)}>{showConfirmation ? 'Hide' : 'Show'}</button>
          </span>
        </label>
      </div>}

      {step === 1 && <div className="onboarding-panel">
        <h3>Your education</h3>
        <p className="muted">This information is self-reported. Only the platform administrator can verify your qualifications.</p>
        <label>Current education status
          <select value={data.teacher_type} onChange={(e) => update('teacher_type', e.target.value)}>
            <option value="qualified_teacher">Qualified teacher</option>
            <option value="student">Student teacher</option>
          </select>
        </label>
        <label>Education institution<input maxLength="160" value={data.institution} onChange={(e) => update('institution', e.target.value)} placeholder="e.g. University of Teacher Education" required /></label>
        <label>{data.teacher_type === 'student' ? 'Degree programme' : 'Qualification / degree'}
          <input maxLength="160" value={data.program_name} onChange={(e) => update('program_name', e.target.value)} placeholder="e.g. Primary education" required />
        </label>
        {data.teacher_type === 'student' && <label>Current semester
          <input type="number" min="1" max="14" step="1" value={data.study_semester} onChange={(e) => update('study_semester', e.target.value)} required />
        </label>}
      </div>}

      {step === 2 && <div className="onboarding-panel">
        <h3>Qualification documents</h3>
        <p className="muted">Upload at least one document, such as a teaching diploma or proof of enrolment. Up to three files: PDF, JPG or PNG, maximum 10 MB each.</p>
        <label className="onboarding-upload">
          <span className="onboarding-upload-heading">Choose qualification documents</span>
          <span className="onboarding-upload-area">
            <span className="onboarding-upload-icon" aria-hidden="true">↑</span>
            <strong>{data.documents.length ? 'Change selected documents' : 'Select files to upload'}</strong>
            <span>PDF, JPG or PNG · Up to 3 files · 10 MB each</span>
          </span>
          <input className="onboarding-upload-input" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => update('documents', Array.from(e.target.files || []))} aria-label="Choose qualification documents" required />
        </label>
        {data.documents.length > 0 && <ul className="onboarding-files">
          {data.documents.map((file, i) => <li key={file.name + i}>{file.name} · {(file.size / 1024).toFixed(0)} KB</li>)}
        </ul>}
        <p className="muted">Documents are uploaded only when you submit the registration. They are not saved in browser storage.</p>
      </div>}

      {step === 3 && <div className="onboarding-panel">
        <h3>Teaching profile</h3>
        <p className="muted">Which subjects would you like to teach? Your choices are preferences, not verified teaching qualifications.</p>
        {catalogLoading ? <p role="status">Loading subjects …</p> :
          catalogError ? <p role="alert" className="alert error">{catalogError}</p> :
            !subjects.length ? <p className="alert error">No teaching subjects are available yet. A school administrator must set up the subject catalogue first.</p> :
              <fieldset className="onboarding-subjects">
                <legend>Preferred subjects (select at least one)</legend>
                <SubjectChoiceGrid subjects={subjects}
                  selectedKeys={data.subject_ids.map((id) => {
                    const subject = subjects.find((item) => item.id === id)
                    return subject ? subject.id + ':' + subject.level : ''
                  })}
                  onToggle={(subject) => toggleSubject(subject.id)} />
              </fieldset>}
        <label>Years of teaching experience
          <input type="number" min="0" max="60" step="1" value={data.years_experience} onChange={(e) => update('years_experience', e.target.value)} />
        </label>
        <label>Additional information (optional)
          <textarea rows="3" maxLength="1000" value={data.teaching_notes} onChange={(e) => update('teaching_notes', e.target.value)} placeholder="e.g. internships or previous teaching experience" />
        </label>
      </div>}

      {step === 4 && <div className="onboarding-panel">
        <h3>Review your information</h3>
        <p className="muted">Check your information before creating your account and submitting it for verification.</p>
        <dl className="onboarding-review">
          <div><dt>Name</dt><dd>{data.full_name}</dd></div>
          <div><dt>Email</dt><dd>{data.email}</dd></div>
          <div><dt>Education</dt><dd>{educationName}</dd></div>
          <div><dt>Institution</dt><dd>{data.institution}</dd></div>
          <div><dt>Qualification / degree programme</dt><dd>{data.program_name}</dd></div>
          {data.teacher_type === 'student' && <div><dt>Semester</dt><dd>{data.study_semester}</dd></div>}
          <div><dt>Documents</dt><dd>{data.documents.length} file(s)</dd></div>
          <div><dt>Preferred subjects</dt><dd>{selectedSubjects.map((s) => s.name).join(', ')}</dd></div>
          <div><dt>Years of experience</dt><dd>{data.years_experience}</dd></div>
        </dl>
        <p className="onboarding-privacy">Submitting your registration sends your information to the platform administrator for review. It does not grant permission to teach.</p>
      </div>}
      {error && <p className="alert error" role="alert">{error}</p>}
      <div className="onboarding-actions">
        <button type="button" className="secondary" disabled={busy}
          onClick={() => { setError(''); if (step === 0) onBack(); else setStep((n) => n - 1) }}>
          {step === 0 ? '← Back to sign in' : '← Back'}
        </button>
        <button className="primary" type="submit" disabled={busy || (step === 3 && !subjects.length)}>
          {busy ? 'Submitting …' : step === 4 ? 'Submit registration →' : 'Continue →'}
        </button>
      </div>
    </form>
  </div>
}
