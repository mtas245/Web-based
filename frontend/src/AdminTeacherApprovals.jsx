import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import { validReview } from './verification-utils'
import SubjectChoiceGrid from './SubjectChoiceGrid'
import './verification.css'

/** Platform-only verification review; no legacy boolean approval action. */
export default function AdminTeacherApprovals({ token, onPendingCountChange }) {
  const [pending, setPending] = useState([])
  const [subjects, setSubjects] = useState([])
  const [people, setPeople] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [checked, setChecked] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function fetchReviews() {
    const [reviews, catalog, teachers] = await Promise.all([
      apiRequest('/verification/pending', { token }),
      apiRequest('/subjects/', { token }),
      apiRequest('/teachers/', { token }),
    ])
    setPending(reviews)
    setSubjects(catalog)
    setPeople(teachers)
    onPendingCountChange?.(reviews.length)
    return reviews
  }

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest('/verification/pending', { token }),
      apiRequest('/subjects/', { token }),
      apiRequest('/teachers/', { token }),
    ]).then(([reviews, catalog, teachers]) => {
      if (!active) return
      setPending(reviews)
      setSubjects(catalog)
      setPeople(teachers)
      onPendingCountChange?.(reviews.length)
    }).catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, onPendingCountChange])

  function choose(teacherId) {
    setSelectedId(teacherId)
    setChecked([])
    setNote('')
    setError('')
    setNotice('')
  }

  function toggle(subject) {
    const identifier = subject.id + ':' + subject.level
    setChecked((current) => current.includes(identifier)
      ? current.filter((value) => value !== identifier)
      : [...current, identifier])
  }

  async function decide(decision) {
    const scopes = checked.map((value) => {
      const [subjectId, schoolLevel] = value.split(':')
      return { subject_id: Number(subjectId), school_level: schoolLevel }
    })
    const validation = validReview(decision, scopes, note)
    if (validation) { setError(validation); return }
    if (!window.confirm('Save this verification decision?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/verification/' + selectedId + '/review', {
        token, method: 'POST',
        body: JSON.stringify({ decision, scopes: decision === 'verified' ? scopes : [], note: note.trim() || null }),
      })
      await fetchReviews()
      setSelectedId(null)
      setChecked([])
      setNote('')
      setNotice('Verification decision saved.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const selected = pending.find((item) => item.teacher_id === selectedId)
  const identity = (id) => people.find((item) => item.id === id)
  return <section className="table-card platform-reviews-card" aria-label="Teacher qualification verification">
    <div className="card-heading"><div>
      <h2>Qualification Reviews <span className="teacher-count">{pending.length}</span></h2>
      <p className="muted">Submitted applications only. Verify supporting documents and exact subject and school-level permissions before approval.</p>
    </div><button className="secondary" disabled={busy || loading} onClick={async () => {
      setLoading(true)
      setError('')
      try { await fetchReviews() } catch (err) { setError(err.message) } finally { setLoading(false) }
    }}>↻ Refresh</button></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {notice && <p role="status" className="alert success">{notice}</p>}
    {loading ? <p className="muted">Loading reviews …</p>
      : !pending.length ? <div className="empty">There are no pending qualification reviews.</div>
      : <div className="verification-review-grid">
        <div className="verification-review-list">
          {pending.map((item) => <button type="button" key={item.teacher_id}
            className={'verification-select ' + (selectedId === item.teacher_id ? 'selected' : '')}
            onClick={() => choose(item.teacher_id)} disabled={busy}>
            <strong>{identity(item.teacher_id)?.full_name || 'Teacher #' + item.teacher_id}</strong>
            <small>{item.teacher_type === 'student' ? 'Student teacher' : 'Qualified teacher'} · {item.document_ids.length} document(s)</small>
          </button>)}
        </div>
        {selected ? <div className="verification-review-details">
          <h3>{identity(selectedId)?.full_name || 'Teacher #' + selectedId}</h3>
          <p className="muted">{identity(selectedId)?.email || ''}</p>
          <p className="muted">Review status: {({ pending_review: 'Pending review', changes_requested: 'Changes requested', verified: 'Verified', rejected: 'Rejected' })[selected.verification_status] || selected.verification_status}</p>
          {selected.education && <div className="verification-education">
            <h4>Education details (self-reported)</h4>
            <dl className="onboarding-review">
              <div><dt>Institution</dt><dd>{selected.education.institution}</dd></div>
              <div><dt>Qualification / degree programme</dt><dd>{selected.education.program_name}</dd></div>
              {selected.education.study_semester != null && <div><dt>Semester</dt><dd>{selected.education.study_semester}</dd></div>}
              <div><dt>Experience</dt><dd>{selected.education.years_experience} years</dd></div>
              <div><dt>Preferred subjects</dt><dd>{subjects.filter((subject) =>
                selected.preferred_subject_ids?.includes(subject.id)).map((subject) => subject.name).join(', ') || 'None'}</dd></div>
              {selected.education.teaching_notes && <div><dt>Additional information</dt><dd>{selected.education.teaching_notes}</dd></div>}
            </dl>
          </div>}
          <h4>Supporting Documents</h4>
          <ul className="verification-doc-list">
            {selected.document_ids.map((id, index) => <li key={id}>
              <a href={'/api/v1/auth/documents/' + selectedId + '/' + encodeURIComponent(id)}
                onClick={(event) => {
                  event.preventDefault()
                  ;(async () => {
                    try {
                      const response = await fetch('/api/v1/auth/documents/' + selectedId + '/' + encodeURIComponent(id), {
                        headers: { Authorization: 'Bearer ' + token },
                      })
                      if (!response.ok) throw new Error('Could not download the document.')
                      const blob = await response.blob()
                      const url = URL.createObjectURL(blob)
                      const link = document.createElement('a')
                      link.href = url
                      link.download = 'qualification-document-' + (index + 1) + '.' + id.split('.').pop()
                      link.click()
                      setTimeout(() => URL.revokeObjectURL(url), 1000)
                    } catch (err) { setError(err.message) }
                  })()
                }}>Download document {index + 1}</a>
            </li>)}
          </ul>
          <h4>Verified Teaching Subjects</h4>
          <p className="muted">Select only subjects and school levels supported by the reviewed evidence. No permissions are granted when requesting changes or rejecting an application.</p>
          <div className="verification-subjects">
            <SubjectChoiceGrid subjects={subjects} selectedKeys={checked}
              onToggle={toggle} disabled={busy} label="Verified Teaching Subjects" />
          </div>
          {checked.length > 0 && <p className="verification-selection-summary">
            {checked.length} subject permissions selected. Check each selection against the supporting documents.
          </p>}
          <label className="verification-review-reason">Review Notes / Reason
            <textarea rows="3" maxLength="1000" value={note} onChange={(event) => setNote(event.target.value)}
              placeholder="Required when requesting changes or rejecting an application" disabled={busy} />
          </label>
          <div className="verification-review-actions">
            <button className="primary" disabled={busy} onClick={() => decide('verified')}>Approve Qualifications</button>
            <button className="verification-changes" disabled={busy} onClick={() => decide('changes_requested')}>Request Changes</button>
            <button className="verification-reject" disabled={busy} onClick={() => decide('rejected')}>Reject Application</button>
          </div>
        </div> : <div className="verification-review-details muted">Select a teacher on the left to review their application.</div>}
      </div>}
  </section>
}
