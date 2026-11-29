import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import AdminGroupOffers from './AdminGroupOffers'
import { blankTeachingUnit, validateTeachingUnitGroup, localISODate, summarizeUnitStatuses, teachingUnitStatusLabel } from './teaching-unit-utils'
import './teaching-units.css'

function lessonSummary(unit, nameOf) {
  return `${unit.date} · ${unit.start_time.slice(0, 5)}–${unit.end_time.slice(0, 5)} · ${unit.grade_level} · ${nameOf(unit.subject_id)}`
}

export default function AdminTeachingUnits({ token, grades, subjects }) {
  const [groups, setGroups] = useState([])
  const [groupApplications, setGroupApplications] = useState([])
  const [showCreate, setShowCreate] = useState(false)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [units, setUnits] = useState([blankTeachingUnit()])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)

  async function reload() {
    const [response, applications] = await Promise.all([
      apiRequest('/assignment-groups/', { token }),
      apiRequest('/assignment-groups/applications/school', { token }),
    ])
    setGroups(response)
    setGroupApplications(applications)
    return response
  }

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest('/assignment-groups/', { token }),
      apiRequest('/assignment-groups/applications/school', { token }),
    ]).then(([result, applications]) => {
      if (!active) return
      setGroups(result)
      setGroupApplications(applications)
    })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  function edit(index, key, value) {
    setUnits((before) => before.map((unit, i) => i === index
      ? { ...unit, [key]: value, ...(key === 'grade_level' ? { subject_id: '' } : {}) }
      : unit))
    setError('')
  }

  function addUnit() {
    if (units.length >= 20) return
    const previous = units[units.length - 1]
    setUnits((before) => [...before, {
      ...blankTeachingUnit(), date: previous.date, grade_level: previous.grade_level,
    }])
  }

  async function create(event) {
    event.preventDefault()
    const validation = validateTeachingUnitGroup(title, units)
    if (validation) { setError(validation); return }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/assignment-groups/', {
        token, method: 'POST', body: JSON.stringify({
          title: title.trim(), note: note.trim() || null,
          units: units.map((unit) => ({
            date: unit.date, grade_level: unit.grade_level,
            subject_id: Number(unit.subject_id),
            start_time: unit.start_time, end_time: unit.end_time,
            note: unit.note.trim() || null,
          })),
        }),
      })
      await reload()
      setShowCreate(false)
      setTitle('')
      setNote('')
      setUnits([blankTeachingUnit()])
      setNotice('Die Unterrichtsgruppe wurde mit allen Lektionen gespeichert.')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  async function closeGroup(groupId) {
    if (!window.confirm('Diese Unterrichtsgruppe und ihre offenen Lektionen schliessen?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/${groupId}/close`, { token, method: 'PATCH' })
      await reload()
      setNotice('Die Unterrichtsgruppe wurde geschlossen.')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  const subjectName = (id) => subjects.find((subject) => subject.id === id)?.name || `Fach #${id}`
  const today = localISODate()
  return <section id="teaching-units" className="table-card teaching-groups" aria-label="Unterrichtsgruppen">
    <div className="card-heading">
      <div><h2>Unterrichtsgruppen <span className="teacher-count">{groups.length}</span></h2>
        <p className="muted">Mehrere Lektionen gemeinsam ausschreiben. Einzelanfragen bleiben unverändert.</p>
      </div>
      <div className="teaching-group-toolbar">
        <button type="button" className="secondary" disabled={busy || loading}
          onClick={async () => {
            setBusy(true)
            setError('')
            try { await reload() } catch (err) { setError(err.message) } finally { setBusy(false) }
          }}>↻ Gruppen aktualisieren</button>
        <button type="button" className="primary" disabled={busy}
          onClick={() => { setShowCreate((value) => !value); setError(''); setNotice('') }}>
          {showCreate ? 'Formular schliessen' : '＋ Unterrichtsgruppe'}
        </button>
      </div>
    </div>
    {notice && <p role="status" className="alert success">{notice}</p>}
    {error && <p role="alert" className="alert error">{error}</p>}
    {showCreate && <form className="teaching-group-form" onSubmit={create}>
      <div className="teaching-group-basics">
        <label>Bezeichnung der Unterrichtsgruppe
          <input value={title} maxLength="160" onChange={(e) => setTitle(e.target.value)}
            placeholder="z. B. Vertretung Dienstagvormittag" required />
        </label>
        <label>Allgemeine Bemerkung (optional)
          <textarea rows="2" maxLength="1000" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="teaching-unit-heading"><h3>Lektionen <span className="teacher-count">{units.length}</span></h3>
        <button className="secondary" type="button" disabled={busy || units.length >= 20} onClick={addUnit}>＋ Lektion hinzufügen</button>
      </div>
      {units.map((unit, index) => {
        const level = unit.grade_level.startsWith('KG') ? 'kg' : 'primary'
        return <div className="teaching-unit-editor" key={unit.key}>
          <div className="teaching-unit-editor-title"><strong>Lektion {index + 1}</strong>
            <button type="button" className="ghost" disabled={busy || units.length === 1}
              onClick={() => setUnits((previous) => previous.filter((item) => item.key !== unit.key))}>Entfernen</button>
          </div>
          <div className="teaching-unit-fields">
            <label>Datum<input type="date" min={today} value={unit.date}
              onChange={(e) => edit(index, 'date', e.target.value)} required /></label>
            <label>Klasse<select value={unit.grade_level}
              onChange={(e) => edit(index, 'grade_level', e.target.value)} required>
                <option value="">Klasse wählen</option>{grades.map((grade) =>
                  <option value={grade} key={grade}>{grade}</option>)}
              </select></label>
            <label>Fach<select value={unit.subject_id}
              onChange={(e) => edit(index, 'subject_id', e.target.value)} required>
                <option value="">Fach wählen</option>{subjects.filter((subject) => subject.level === level).map((subject) =>
                  <option value={subject.id} key={subject.id}>{subject.name}</option>)}
              </select></label>
            <label>Beginn<input type="time" value={unit.start_time}
              onChange={(e) => edit(index, 'start_time', e.target.value)} required /></label>
            <label>Ende<input type="time" value={unit.end_time}
              onChange={(e) => edit(index, 'end_time', e.target.value)} required /></label>
            <label className="teaching-unit-note">Bemerkung (optional)<input maxLength="1000" value={unit.note}
              onChange={(e) => edit(index, 'note', e.target.value)} /></label>
          </div>
        </div>
      })}
      <div className="form-actions">
        <button type="button" className="secondary" onClick={() => setShowCreate(false)} disabled={busy}>Abbrechen</button>
        <button type="submit" className="primary" disabled={busy || !subjects.length || !grades.length}>
          {busy ? 'Wird gespeichert …' : 'Unterrichtsgruppe erstellen →'}
        </button>
      </div>
    </form>}
    {loading ? <p className="muted" role="status">Unterrichtsgruppen werden geladen …</p>
      : groups.length ? <div className="teaching-group-list">{groups.map((group) => <article className="teaching-group-item" key={group.id}>
        <div className="teaching-group-item-header">
          <div><h3>{group.title}</h3><p className="muted">{group.units.length} Lektion(en) · {group.school_name || 'Schule'}</p>
            <p className="teaching-group-progress">{summarizeUnitStatuses(group.units).filled} von {group.units.length} Lektionen besetzt · {summarizeUnitStatuses(group.units).open} offen</p>
            {group.note && <p className="muted">{group.note}</p>}
          </div>
          <div className="teaching-group-item-actions"><span className={'status ' + (group.status === 'open' ? 'open' : 'closed')}>
            {group.status === 'open' ? 'Offen' : 'Geschlossen'}</span>
            {group.status === 'open' && <button className="secondary" disabled={busy}
              onClick={() => closeGroup(group.id)}>Gruppe schliessen</button>}
          </div>
        </div>
        <ol className="teaching-unit-list teaching-status-list">{group.units.map((unit) => <li key={unit.id}><span>{lessonSummary(unit, subjectName)}</span><span className={`status ${unit.status}`}>{teachingUnitStatusLabel(unit.status)}</span></li>)}</ol>
        <div className="teaching-group-applications"><h4>Teilbewerbungen · {groupApplications.filter((app) => app.group_id === group.id).length}</h4>
          {groupApplications.filter((app) => app.group_id === group.id).map((app) => <div key={app.id} className="teaching-group-app-entry">
            <strong>{app.teacher_name || 'Lehrperson #' + app.teacher_id}</strong> · {app.unit_ids.length} Lektion(en) · {app.status === 'pending' ? 'Ausstehend' : app.status}
            <ul>{app.unit_ids.map((unitId) => {
              const unit = group.units.find((item) => item.id === unitId)
              return <li key={unitId}>{unit ? lessonSummary(unit, subjectName) : 'Lektion #' + unitId}</li>
            })}</ul>
          </div>)}
          {!groupApplications.some((app) => app.group_id === group.id) && <p className="muted">Noch keine Teilbewerbungen.</p>}
        </div>
      </article>)}</div>
        : <div className="empty">Noch keine Unterrichtsgruppen erfasst.</div>}
    <AdminGroupOffers token={token} groups={groups} applications={groupApplications} />
  </section>
}
