import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import { validReview } from './verification-utils'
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
    if (!window.confirm('Prüfentscheid verbindlich speichern?')) return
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
      setNotice('Prüfentscheid wurde gespeichert.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const selected = pending.find((item) => item.teacher_id === selectedId)
  const identity = (id) => people.find((item) => item.id === id)
  return <section className="table-card" aria-label="Lehrpersonen-Verifizierung">
    <div className="card-heading"><div>
      <h2>Qualifikationen prüfen <span className="teacher-count">{pending.length}</span></h2>
      <p className="muted">Nur eingereichte Anträge. Keine Freigabe ohne geprüfte Nachweise und konkrete Fach-/Schulstufenentscheidung.</p>
    </div><button className="secondary" disabled={busy || loading} onClick={async () => {
      setLoading(true)
      setError('')
      try { await fetchReviews() } catch (err) { setError(err.message) } finally { setLoading(false) }
    }}>↻ Aktualisieren</button></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {notice && <p role="status" className="alert success">{notice}</p>}
    {loading ? <p className="muted">Prüfaufträge werden geladen …</p>
      : !pending.length ? <div className="empty">Aktuell sind keine Qualifikationsprüfungen offen.</div>
      : <div className="verification-review-grid">
        <div className="verification-review-list">
          {pending.map((item) => <button type="button" key={item.teacher_id}
            className={'verification-select ' + (selectedId === item.teacher_id ? 'selected' : '')}
            onClick={() => choose(item.teacher_id)} disabled={busy}>
            <strong>{identity(item.teacher_id)?.full_name || 'Lehrperson #' + item.teacher_id}</strong>
            <small>{item.teacher_type === 'student' ? 'Studierende/r' : 'Diplomierte Lehrperson'} · {item.document_ids.length} Nachweis(e)</small>
          </button>)}
        </div>
        {selected ? <div className="verification-review-details">
          <h3>{identity(selectedId)?.full_name || 'Lehrperson #' + selectedId}</h3>
          <p className="muted">{identity(selectedId)?.email || ''}</p>
          <p className="muted">Prüfstatus: {selected.verification_status}</p>
          {selected.education && <div className="verification-education">
            <h4>Ausbildungsangaben (Selbstauskunft)</h4>
            <dl className="onboarding-review">
              <div><dt>Institution</dt><dd>{selected.education.institution}</dd></div>
              <div><dt>Abschluss / Studiengang</dt><dd>{selected.education.program_name}</dd></div>
              {selected.education.study_semester != null && <div><dt>Semester</dt><dd>{selected.education.study_semester}</dd></div>}
              <div><dt>Erfahrung</dt><dd>{selected.education.years_experience} Jahre</dd></div>
              <div><dt>Fachwünsche</dt><dd>{subjects.filter((subject) =>
                selected.preferred_subject_ids?.includes(subject.id)).map((subject) => subject.name).join(', ') || 'Keine'}</dd></div>
              {selected.education.teaching_notes && <div><dt>Weitere Angaben</dt><dd>{selected.education.teaching_notes}</dd></div>}
            </dl>
          </div>}
          <h4>Nachweise</h4>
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
                      if (!response.ok) throw new Error('Dokument konnte nicht geladen werden.')
                      const blob = await response.blob()
                      const url = URL.createObjectURL(blob)
                      const link = document.createElement('a')
                      link.href = url
                      link.download = 'nachweis-' + (index + 1) + '.' + id.split('.').pop()
                      link.click()
                      setTimeout(() => URL.revokeObjectURL(url), 1000)
                    } catch (err) { setError(err.message) }
                  })()
                }}>Nachweis {index + 1} herunterladen</a>
            </li>)}
          </ul>
          <h4>Freigabeumfang</h4>
          <p className="muted">Nur die tatsächlich nachgewiesenen Fächer auswählen. Bei Nachbesserung oder Ablehnung werden keine Freigaben erteilt.</p>
          <div className="verification-subjects">
            {subjects.filter((subject) => subject.level === 'kg' || subject.level === 'primary').map((subject) =>
              <label key={subject.id}><input type="checkbox"
                checked={checked.includes(subject.id + ':' + subject.level)}
                onChange={() => toggle(subject)} disabled={busy} />
                {subject.name} · {subject.level === 'kg' ? 'Kindergarten' : 'Primarstufe'}
              </label>)}
          </div>
          <label className="verification-review-reason">Prüfnotiz / Begründung
            <textarea rows="3" maxLength="1000" value={note} onChange={(event) => setNote(event.target.value)}
              placeholder="Bei Nachbesserung oder Ablehnung erforderlich" disabled={busy} />
          </label>
          <div className="verification-review-actions">
            <button className="primary" disabled={busy} onClick={() => decide('verified')}>Qualifikationen freigeben</button>
            <button className="secondary" disabled={busy} onClick={() => decide('changes_requested')}>Nachbesserung verlangen</button>
            <button className="secondary" disabled={busy} onClick={() => decide('rejected')}>Ablehnen</button>
          </div>
        </div> : <div className="verification-review-details muted">Wähle links eine Lehrperson, um den Prüfauftrag zu bearbeiten.</div>}
      </div>}
  </section>
}
