import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import './verification.css'

const STATUS_LABEL = {
  draft: 'Noch nicht eingereicht',
  pending_review: 'In Prüfung',
  changes_requested: 'Nachbesserung erforderlich',
  verified: 'Verifiziert',
  rejected: 'Abgelehnt',
}

const CAN_EDIT = new Set(['draft', 'changes_requested', 'rejected'])
const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png']

export function checkQualificationFiles(files, existingCount) {
  if (!files.length) return 'Bitte wähle mindestens eine Datei aus.'
  if (files.length + existingCount > 3) return 'Es sind maximal drei Nachweise insgesamt erlaubt.'
  for (const file of files) {
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!ACCEPTED_EXTENSIONS.includes(extension)) return 'Nur PDF-, JPG- und PNG-Dateien sind erlaubt.'
    if (!file.size || file.size > 10 * 1024 * 1024) return 'Jede Datei muss zwischen 1 Byte und 10 MB gross sein.'
  }
  return ''
}

export default function TeacherVerification({ token, user, onLogout }) {
  const [profile, setProfile] = useState(null)
  const [kind, setKind] = useState('qualified_teacher')
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function refresh() {
    const current = await apiRequest('/verification/me', { token })
    setProfile(current)
    if (current.teacher_type) setKind(current.teacher_type)
    return current
  }

  useEffect(() => {
    let active = true
    apiRequest('/verification/me', { token })
      .then((current) => {
        if (!active) return
        setProfile(current)
        if (current.teacher_type) setKind(current.teacher_type)
      })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  async function run(action, success) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      await refresh()
      setNotice(success)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function upload(event) {
    event.preventDefault()
    const validationError = checkQualificationFiles(files, profile.document_ids.length)
    if (validationError) { setError(validationError); return }
    await run(async () => {
      const body = new FormData()
      files.forEach((file) => body.append('documents', file))
      await apiRequest('/verification/me/documents', { method: 'POST', token, body })
      setFiles([])
      event.currentTarget?.reset?.()
    }, 'Deine Nachweise wurden hochgeladen.')
  }

  async function submit(event) {
    event.preventDefault()
    if (!profile.document_ids.length) { setError('Bitte lade zuerst einen Nachweis hoch.'); return }
    if (!window.confirm('Deine Nachweise jetzt zur Prüfung einreichen?')) return
    await run(() => apiRequest('/verification/me/submit', {
      token,
      method: 'POST',
      body: JSON.stringify({ teacher_type: kind }),
    }), 'Deine Unterlagen wurden zur Prüfung eingereicht.')
  }

  const state = profile?.verification_status || 'draft'
  const canEdit = profile && CAN_EDIT.has(state)
  return <div className="teacher-layout">
    <header className="teacher-topbar">
      <div className="brand"><span className="brand-icon">E</span> EduSub</div>
      <div className="teacher-actions"><span>{user.full_name}</span><button className="ghost" onClick={onLogout}>Abmelden ↗</button></div>
    </header>
    <main className="teacher-content verification-workspace">
      <div className="page-heading"><div>
        <span className="eyebrow dark">LEHRPERSONENBEREICH · PROFILPRÜFUNG</span>
        <h1>Deine Qualifikation</h1>
        <p className="muted">Reiche deine Ausbildungsnachweise ein und verfolge den Prüfstatus. Vor der Freigabe sind keine Bewerbungen möglich.</p>
      </div><button className="secondary" disabled={busy || loading} onClick={() => run(refresh, 'Status aktualisiert.')}>↻ Aktualisieren</button></div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {notice && <p className="alert success" role="status">{notice}</p>}
      {loading ? <section className="table-card" role="status">Prüfstatus wird geladen …</section> : !profile
        ? <section className="table-card"><p>Dein Prüfstatus konnte nicht geladen werden.</p></section>
        : <div className="verification-grid">
          <section className="table-card">
            <div className="card-heading"><div><h2>Prüfstatus</h2><span className={'verification-status status-' + state}>{STATUS_LABEL[state] || state}</span></div></div>
            {profile.review_message && <p className="verification-review-note"><strong>Rückmeldung zur Prüfung:</strong> {profile.review_message}</p>}
            {state === 'pending_review' && <p className="muted">Deine Unterlagen werden geprüft. Du kannst in dieser Zeit keine weiteren Dateien hinzufügen.</p>}
            {state === 'verified' && <>
              <p>Deine Qualifikationen wurden geprüft.</p>
              <ul>{profile.verified_scopes.map((scope) => <li key={scope.subject_id + '-' + scope.school_level}>Fach #{scope.subject_id} · {scope.school_level === 'kg' ? 'Kindergarten' : 'Primarstufe'}</li>)}</ul>
              <button className="primary" onClick={() => window.location.reload()}>Zum Lehrpersonenbereich</button>
            </>}
            {canEdit && <>
              <form className="stack verification-form" onSubmit={submit}>
                <label>Ausbildungsstatus
                  <select value={kind} onChange={(event) => setKind(event.target.value)} disabled={busy}>
                    <option value="qualified_teacher">Diplomierte Lehrperson</option>
                    <option value="student">Lehramtsstudent/in</option>
                  </select>
                </label>
                <p className="muted">Die Plattform prüft Ausbildungsnachweise und legt fest, welche Fächer und Schulstufen freigegeben werden. Eine Studienbestätigung ist keine automatische Unterrichtsberechtigung.</p>
                <button className="primary" disabled={busy || !profile.document_ids.length}>{busy ? 'Wird verarbeitet …' : 'Zur Prüfung einreichen'}</button>
              </form>
            </>}
          </section>
          <section className="table-card">
            <div className="card-heading"><div><h2>Deine Nachweise</h2><p className="muted">PDF, JPG oder PNG · höchstens 10 MB pro Datei · maximal 3 Dokumente</p></div></div>
            {profile.document_ids.length
              ? <ul className="verification-doc-list">{profile.document_ids.map((id, index) =>
                <li key={id}>Nachweis {index + 1} · {id.split('.').pop()?.toUpperCase()}
                  <button className="secondary" type="button" disabled={busy}
                    onClick={async () => {
                      try {
                        const response = await fetch('/api/v1/auth/documents/' + user.id + '/' + encodeURIComponent(id), {
                          headers: { Authorization: 'Bearer ' + token },
                        })
                        if (!response.ok) throw new Error('Dokument konnte nicht geladen werden.')
                        const blob = await response.blob()
                        const url = URL.createObjectURL(blob)
                        const anchor = document.createElement('a')
                        anchor.href = url
                        anchor.download = 'nachweis-' + (index + 1) + '.' + id.split('.').pop()
                        anchor.click()
                        URL.revokeObjectURL(url)
                      } catch (err) { setError(err.message) }
                    }}>Herunterladen</button>
                </li>)}</ul>
              : <p className="muted">Noch keine Nachweise hochgeladen.</p>}
            {canEdit && <form className="stack verification-form" onSubmit={upload}>
              <label>Nachweise auswählen
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={(event) => setFiles(Array.from(event.target.files || []))} disabled={busy} />
              </label>
              <button className="secondary" type="submit" disabled={busy || !files.length}>Nachweise hochladen</button>
            </form>}
          </section>
        </div>}
      <footer className="footer">EduSub · Qualifikationsprüfung · geschützter Dokumentenzugriff</footer>
    </main>
  </div>
}
