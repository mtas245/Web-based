import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import './teaching-units.css'

function compatible(unit, scopes) {
  const level = unit.grade_level.startsWith('KG') ? 'kg' : 'primary'
  return scopes.some((scope) => scope.subject_id === unit.subject_id && scope.school_level === level)
}

function lessonLabel(unit, nameOf) {
  return `${unit.date} · ${unit.start_time.slice(0, 5)}–${unit.end_time.slice(0, 5)} · ${unit.grade_level} · ${nameOf(unit.subject_id)}`
}

export default function TeacherTeachingGroups({ token, subjects }) {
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
      setError('Wähle mindestens eine passende Lektion aus.')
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
      setNotice('Deine Teilbewerbung wurde gespeichert. Die Schule muss sie noch prüfen.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const subjectName = (id) => subjects.find((subject) => subject.id === id)?.name || `Fach #${id}`
  const applied = new Map(applications.map((application) => [application.group_id, application]))

  return <section className="table-card teacher-group-preview" aria-label="Unterrichtsgruppen">
    <div className="card-heading"><div>
      <h2>Unterrichtsgruppen <span className="teacher-count">{groups.length}</span></h2>
      <p className="muted">Wähle nur die Lektionen aus, für die deine Qualifikationen freigegeben wurden. Eine Bewerbung ist noch keine Zusage.</p>
    </div><button type="button" className="secondary" disabled={busy || loading} onClick={async () => {
      setBusy(true); setError(''); setNotice('')
      try { await load() } catch (err) { setError(err.message) } finally { setBusy(false) }
    }}>↻ Aktualisieren</button></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {notice && <p role="status" className="alert success">{notice}</p>}
    {loading ? <p role="status" className="muted">Unterrichtsgruppen werden geladen …</p>
      : !groups.length ? <div className="empty">Noch keine offenen Unterrichtsgruppen vorhanden.</div>
        : groups.map((group) => {
          const application = applied.get(group.id)
          const selected = selection[group.id] || []
          return <article key={group.id} className="teaching-group-item">
            <div className="teaching-group-item-header"><div>
              <h3>{group.title}</h3>
              <p className="muted">{group.school_name || 'Schule'} · {group.units.length} offene Lektion(en)</p>
              {group.note && <p className="muted">{group.note}</p>}
            </div>
              {application && <span className="status open">✓ Bewerbung ausstehend</span>}
            </div>
            <div className="teaching-app-unit-list" role="group" aria-label={`Lektionen in ${group.title}`}>
              {group.units.map((unit) => {
                const eligible = compatible(unit, scopes)
                const previouslySelected = application?.unit_ids.includes(unit.id)
                return <label key={unit.id} className={'teaching-app-unit ' + (!eligible ? 'ineligible' : '')}>
                  <input type="checkbox" checked={application ? Boolean(previouslySelected) : selected.includes(unit.id)}
                    disabled={busy || Boolean(application) || !eligible}
                    onChange={() => toggle(group.id, unit.id)} />
                  <span>{lessonLabel(unit, subjectName)}</span>
                  <small>{previouslySelected ? 'Beworben' : eligible ? 'Freigegeben' : 'Keine Freigabe'}</small>
                </label>
              })}
            </div>
            {!application && <div className="teaching-app-actions">
              <span className="muted">{selected.length} Lektion(en) ausgewählt</span>
              <button className="primary" type="button" disabled={busy || !selected.length}
                onClick={() => submit(group.id)}>
                {busy ? 'Wird gesendet …' : 'Für ausgewählte Lektionen bewerben →'}
              </button>
            </div>}
          </article>
        })}
    {applications.length > 0 && <div className="teaching-my-applications">
      <h3>Meine Teilbewerbungen</h3>
      <ul>{applications.map((app) => <li key={app.id}>
        Gruppe #{app.group_id} · {app.unit_ids.length} Lektion(en) · {app.status === 'pending' ? 'Ausstehend' : 'Zurückgezogen'}
      </li>)}</ul>
    </div>}
  </section>
}
