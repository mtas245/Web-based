import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import { hasVerifiedLessonScope } from './teaching-unit-utils'
import './teaching-units.css'

function LessonDetails({ unit, subjectName }) {
  const formattedDate = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date(`${unit.date}T12:00:00`))
  return <span className="lesson-details">
    <strong className="lesson-subject">{subjectName(unit.subject_id)}</strong>
    <span className="lesson-meta">
      <span><span aria-hidden="true">▦</span> {formattedDate}</span>
      <span><span aria-hidden="true">◷</span> {unit.start_time.slice(0, 5)}–{unit.end_time.slice(0, 5)}</span>
      <span>Class {unit.grade_level}</span>
    </span>
  </span>
}

export default function TeacherTeachingGroups({ token, subjects, applicationsOnly = false }) {
  const [groups, setGroups] = useState([])
  const [applications, setApplications] = useState([])
  const [scopes, setScopes] = useState([])
  const [selection, setSelection] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    const [available, mine, profile] = await Promise.all([
      apiRequest('/assignment-groups/open', { token }),
      apiRequest('/assignment-groups/applications/my', { token }),
      apiRequest('/verification/me', { token }),
    ])
    setGroups(available)
    setApplications(mine)
    setScopes(profile.verified_scopes || [])
  }

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest('/assignment-groups/open', { token }),
      apiRequest('/assignment-groups/applications/my', { token }),
      apiRequest('/verification/me', { token }),
    ]).then(([available, mine, profile]) => {
      if (!active) return
      setGroups(available)
      setApplications(mine)
      setScopes(profile.verified_scopes || [])
    }).catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  function toggle(groupId, unitId) {
    setSelection((previous) => {
      const selected = previous[groupId] || []
      return { ...previous, [groupId]: selected.includes(unitId)
        ? selected.filter((id) => id !== unitId) : [...selected, unitId] }
    })
    setError('')
    setNotice('')
  }

  async function submit(groupId) {
    const selectedIds = selection[groupId] || []
    if (!selectedIds.length) {
      setError('Select at least one eligible lesson.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/${groupId}/apply`, {
        token, method: 'POST', body: JSON.stringify({ unit_ids: selectedIds }),
      })
      await load()
      setSelection((previous) => ({ ...previous, [groupId]: [] }))
      setNotice('Your application has been saved and is awaiting school review.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const subjectName = (id) => subjects.find((subject) => subject.id === id)?.name || `Subject #${id}`
  const applied = new Map(applications.map((application) => [application.group_id, application]))

  return <section className="table-card teacher-group-preview" aria-label={applicationsOnly ? "My teaching-group applications" : "Teaching groups"}>
    <div className="card-heading"><div>
      <h2>{applicationsOnly ? "Teaching-group applications" : "Teaching groups"} <span className="teacher-count">{applicationsOnly ? applications.length : groups.length}</span></h2>
      <p className="muted">{applicationsOnly ? "Track applications for selected lessons in teaching groups." : "Select lessons that match your verified qualifications. Applying does not confirm an assignment."}</p>
    </div><button type="button" className="secondary" disabled={busy || loading} onClick={async () => {
      setBusy(true); setError(''); setNotice('')
      try { await load() } catch (err) { setError(err.message) } finally { setBusy(false) }
    }}><span className="refresh-symbol" aria-hidden="true">↻</span> Refresh groups</button></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {notice && <p role="status" className="alert success">{notice}</p>}
    {applicationsOnly ? (loading ? <p role="status" className="muted">Loading applications …</p> : null) :
      loading ? <p role="status" className="muted">Loading teaching groups …</p>
      : !groups.length ? <div className="empty">No open teaching groups are available.</div>
        : groups.map((group) => {
          const application = applied.get(group.id)
          const selected = selection[group.id] || []
          return <article key={group.id} className="teaching-group-item">
            <div className="teaching-group-item-header"><div>
              <h3>{group.title}</h3>
              <div className="teaching-group-meta"><span>{group.school_name || 'School'}</span><span className="teaching-open-count">{group.units.filter((unit) => unit.status === 'open').length} open lessons</span></div>
              {group.note && <p className="teaching-group-description">{group.note}</p>}
            </div>
              {application && <span className="status open">✓ Application pending</span>}
            </div>
            <div className="teaching-app-unit-list" role="group" aria-label={`Lessons in ${group.title}`}>
              {group.units.map((unit) => {
                const eligible = hasVerifiedLessonScope(unit, scopes)
                const previouslySelected = application?.unit_ids.includes(unit.id)
                return <label key={unit.id} className={'teaching-app-unit ' + (!eligible ? 'ineligible' : '')}>
                  <input type="checkbox" checked={application ? Boolean(previouslySelected) : selected.includes(unit.id)}
                    disabled={busy || Boolean(application) || !eligible}
                    onChange={() => toggle(group.id, unit.id)} />
                  <LessonDetails unit={unit} subjectName={subjectName} />
                  <small className={'lesson-state ' + (previouslySelected ? 'applied' : eligible ? 'eligible' : 'unavailable')}>{previouslySelected ? 'Applied' : eligible ? 'Eligible' : 'Not qualified'}</small>
                </label>
              })}
            </div>
            {!application && <div className="teaching-app-actions">
              <span className="muted">{selected.length} lesson(s) selected</span>
              <button className="primary" type="button" disabled={busy || !selected.length}
                onClick={() => submit(group.id)}>
                {busy ? 'Submitting …' : 'Apply for selected lessons →'}
              </button>
            </div>}
          </article>
        })}
    {applicationsOnly && <div className="teaching-my-applications">
      {!applicationsOnly && <h3>My group applications</h3>}
      {!applications.length && <p className="muted">You have not applied to any teaching groups yet.</p>}
      <ul>{applications.map((app) => <li key={app.id}>
        Group #{app.group_id} · {app.unit_ids.length} lesson(s) · {app.status === 'pending' ? 'Pending' : 'Withdrawn'}
      </li>)}</ul>
    </div>}
  </section>
}
