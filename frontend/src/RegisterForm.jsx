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
      if (response.is_approved !== false) throw new Error('Unerwarteter Status nach Registrierung.')
      setData(INITIAL) // Do not retain password or document references after success.
      setFinished(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const educationName = data.teacher_type === 'student' ? 'Studierende/r' : 'Diplomierte Lehrperson'
  const selectedSubjects = subjects.filter((subject) => data.subject_ids.includes(subject.id))

  if (finished) return <section className="onboarding-success" role="status">
    <span className="pill">Registrierung eingereicht</span>
    <h2>Dein Prüfauftrag ist angekommen.</h2>
    <p>Dein Konto wurde erstellt. Deine Nachweise und Ausbildungsangaben wurden zur Prüfung eingereicht.</p>
    <p className="muted">Du kannst dich jetzt anmelden und den Prüfstatus verfolgen. Bewerbungen sind erst nach der qualifikationsbezogenen Freigabe möglich.</p>
    <button className="primary full" type="button" onClick={onBack}>Zur Anmeldung →</button>
  </section>

  return <div className="onboarding-wizard">
    <div className="onboarding-head">
      <span className="eyebrow dark">EDUSUB · LEHRPERSONENREGISTRIERUNG</span>
      <h2>Dein Profil erstellen</h2>
      <p className="muted">Fünf kurze Schritte bis zur Prüfung deiner Qualifikation. Bitte verwende in der lokalen Demo nur fiktive Angaben und Testdateien.</p>
    </div>
    <nav aria-label="Registrierungsschritte" className="onboarding-progress">
      {REGISTRATION_STEPS.map((name, index) => <div key={name}
        className={'onboarding-progress-item ' + (index === step ? 'current' : index < step ? 'completed' : '')}
        aria-current={index === step ? 'step' : undefined}>
        <span className="onboarding-step-number">{index < step ? '✓' : index + 1}</span>
        <span>{name}</span>
      </div>)}
    </nav>
    <p className="onboarding-step-caption">Schritt {step + 1} von {REGISTRATION_STEPS.length}</p>

    <form onSubmit={step === 4 ? submit : moveNext} className="stack onboarding-form" noValidate>
      {step === 0 && <div className="onboarding-panel">
        <h3>Persönliche Angaben</h3>
        <label>Vollständiger Name<input autoComplete="name" maxLength="160" value={data.full_name} onChange={(e) => update('full_name', e.target.value)} required /></label>
        <label>E-Mail-Adresse<input type="email" autoComplete="email" value={data.email} onChange={(e) => update('email', e.target.value)} required /></label>
        <label>Telefonnummer<input type="tel" autoComplete="tel" value={data.phone} onChange={(e) => update('phone', e.target.value)} required /></label>
        <label>Passwort (mindestens 8 Zeichen)<input type="password" autoComplete="new-password" value={data.password} onChange={(e) => update('password', e.target.value)} required minLength="8" /></label>
        <label>Passwort bestätigen<input type="password" autoComplete="new-password" value={data.confirm} onChange={(e) => update('confirm', e.target.value)} required minLength="8" /></label>
      </div>}

      {step === 1 && <div className="onboarding-panel">
        <h3>Deine Ausbildung</h3>
        <p className="muted">Diese Angaben sind zunächst Selbstauskünfte. Eine Verifizierung erfolgt ausschliesslich durch den Plattformadministrator.</p>
        <label>Aktueller Ausbildungsstatus
          <select value={data.teacher_type} onChange={(e) => update('teacher_type', e.target.value)}>
            <option value="qualified_teacher">Diplomierte Lehrperson</option>
            <option value="student">Lehramtsstudent/in</option>
          </select>
        </label>
        <label>Ausbildungsinstitution<input maxLength="160" value={data.institution} onChange={(e) => update('institution', e.target.value)} placeholder="z. B. Pädagogische Hochschule" required /></label>
        <label>{data.teacher_type === 'student' ? 'Studiengang' : 'Diplom / Abschluss'}
          <input maxLength="160" value={data.program_name} onChange={(e) => update('program_name', e.target.value)} placeholder="z. B. Primarstufe" required />
        </label>
        {data.teacher_type === 'student' && <label>Studiensemester
          <input type="number" min="1" max="14" step="1" value={data.study_semester} onChange={(e) => update('study_semester', e.target.value)} required />
        </label>}
      </div>}

      {step === 2 && <div className="onboarding-panel">
        <h3>Ausbildungsnachweise</h3>
        <p className="muted">Bitte lade mindestens einen Nachweis hoch, beispielsweise ein Diplom oder eine Studienbestätigung. Maximal drei Dateien, PDF/JPG/PNG, je 10 MB.</p>
        <label>Nachweise auswählen
          <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => update('documents', Array.from(e.target.files || []))} required />
        </label>
        {data.documents.length > 0 && <ul className="onboarding-files">
          {data.documents.map((file, i) => <li key={file.name + i}>{file.name} · {(file.size / 1024).toFixed(0)} KB</li>)}
        </ul>}
        <p className="muted">Dokumente werden erst beim endgültigen Absenden übertragen. Sie werden nicht im lokalen Browserspeicher gespeichert.</p>
      </div>}

      {step === 3 && <div className="onboarding-panel">
        <h3>Unterrichtsprofil</h3>
        <p className="muted">Welche Fächer möchtest du unterrichten? Deine Auswahl ist eine Präferenz, keine Qualifikationsfreigabe.</p>
        {catalogLoading ? <p role="status">Fächer werden geladen …</p> :
          catalogError ? <p role="alert" className="alert error">{catalogError}</p> :
            !subjects.length ? <p className="alert error">Noch keine Unterrichtsfächer vorhanden. Ein Schuladministrator muss zuerst den Fächerkatalog einrichten.</p> :
              <fieldset className="onboarding-subjects">
                <legend>Gewünschte Fächer (mindestens eines)</legend>
                <SubjectChoiceGrid subjects={subjects}
                  selectedKeys={data.subject_ids.map((id) => {
                    const subject = subjects.find((item) => item.id === id)
                    return subject ? subject.id + ':' + subject.level : ''
                  })}
                  onToggle={(subject) => toggleSubject(subject.id)} />
              </fieldset>}
        <label>Bisherige Unterrichtserfahrung in Jahren
          <input type="number" min="0" max="60" step="1" value={data.years_experience} onChange={(e) => update('years_experience', e.target.value)} />
        </label>
        <label>Weitere Angaben (optional)
          <textarea rows="3" maxLength="1000" value={data.teaching_notes} onChange={(e) => update('teaching_notes', e.target.value)} placeholder="z. B. Praktika oder Unterrichtserfahrung" />
        </label>
      </div>}

      {step === 4 && <div className="onboarding-panel">
        <h3>Angaben überprüfen</h3>
        <p className="muted">Kontrolliere deine Angaben, bevor du dein Konto erstellst und den Prüfauftrag einreichst.</p>
        <dl className="onboarding-review">
          <div><dt>Name</dt><dd>{data.full_name}</dd></div>
          <div><dt>E-Mail</dt><dd>{data.email}</dd></div>
          <div><dt>Ausbildung</dt><dd>{educationName}</dd></div>
          <div><dt>Institution</dt><dd>{data.institution}</dd></div>
          <div><dt>Abschluss / Studiengang</dt><dd>{data.program_name}</dd></div>
          {data.teacher_type === 'student' && <div><dt>Semester</dt><dd>{data.study_semester}</dd></div>}
          <div><dt>Nachweise</dt><dd>{data.documents.length} Datei(en)</dd></div>
          <div><dt>Fachpräferenzen</dt><dd>{selectedSubjects.map((s) => s.name).join(', ')}</dd></div>
          <div><dt>Erfahrungsjahre</dt><dd>{data.years_experience}</dd></div>
        </dl>
        <p className="onboarding-privacy">Mit dem Absenden werden deine Daten zur Prüfung durch die Plattformverwaltung übermittelt. Eine Unterrichtsberechtigung wird dadurch noch nicht erteilt.</p>
      </div>}
      {error && <p className="alert error" role="alert">{error}</p>}
      <div className="onboarding-actions">
        <button type="button" className="secondary" disabled={busy}
          onClick={() => { setError(''); if (step === 0) onBack(); else setStep((n) => n - 1) }}>
          {step === 0 ? '← Zur Anmeldung' : '← Zurück'}
        </button>
        <button className="primary" type="submit" disabled={busy || (step === 3 && !subjects.length)}>
          {busy ? 'Wird eingereicht …' : step === 4 ? 'Registrierung verbindlich einreichen →' : 'Weiter →'}
        </button>
      </div>
    </form>
  </div>
}
