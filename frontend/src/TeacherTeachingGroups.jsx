import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import './teaching-units.css'

/** Read-only stage of the new teaching-unit workflow. Partial applications follow. */
export default function TeacherTeachingGroups({ token, subjects }) {
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function refresh() {
    const response = await apiRequest('/assignment-groups/open', { token })
    setGroups(response)
  }

  useEffect(() => {
    let active = true
    apiRequest('/assignment-groups/open', { token })
      .then((items) => { if (active) setGroups(items) })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  const subjectName = (id) => subjects.find((subject) => subject.id === id)?.name || `Fach #${id}`
  return <section className="table-card teacher-group-preview" aria-label="Unterrichtsgruppen">
    <div className="card-heading"><div>
      <h2>Unterrichtsgruppen <span className="teacher-count">{groups.length}</span></h2>
      <p className="muted">Neue Ausschreibungen mit mehreren Lektionen. Teilbewerbungen werden in einem folgenden Entwicklungsschritt ergänzt.</p>
    </div><button type="button" className="secondary" disabled={busy || loading} onClick={async () => {
      setBusy(true)
      setError('')
      try { await refresh() } catch (err) { setError(err.message) } finally { setBusy(false) }
    }}>↻ Aktualisieren</button></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {loading ? <p role="status" className="muted">Unterrichtsgruppen werden geladen …</p>
      : !groups.length ? <div className="empty">Noch keine offenen Unterrichtsgruppen vorhanden.</div>
        : groups.map((group) => <article key={group.id} className="teaching-group-item">
          <div className="teaching-group-item-header"><div>
            <h3>{group.title}</h3>
            <p className="muted">{group.school_name || 'Schule'} · {group.units.length} offene Lektion(en)</p>
            {group.note && <p className="muted">{group.note}</p>}
          </div></div>
          <ol className="teaching-unit-list">{group.units.map((unit) => <li key={unit.id}>
            {unit.date} · {unit.start_time.slice(0, 5)}–{unit.end_time.slice(0, 5)}
            {' · '}{unit.grade_level}{' · '}{subjectName(unit.subject_id)}
          </li>)}</ol>
        </article>)}
  </section>
}
