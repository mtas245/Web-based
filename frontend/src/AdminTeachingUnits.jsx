import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import AdminGroupOffers from './AdminGroupOffers'
import { blankTeachingUnit, validateTeachingUnitGroup, localISODate, summarizeUnitStatuses, teachingUnitStatusLabel } from './teaching-unit-utils'
import './teaching-units.css'

function lessonSummary(unit, nameOf) {
  return `${unit.date} · ${unit.start_time.slice(0, 5)}–${unit.end_time.slice(0, 5)} · ${unit.grade_level} · ${nameOf(unit.subject_id)}`
}

export default function AdminTeachingUnits({ token, grades, subjects, mode = 'groups' }) {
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
      setNotice('Teaching group created with all lessons.')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  async function closeGroup(groupId) {
    if (!window.confirm('Close this teaching group and its open lessons?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/${groupId}/close`, { token, method: 'PATCH' })
      await reload()
      setNotice('Teaching group closed.')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  const subjectName = (id) => subjects.find((subject) => subject.id === id)?.name || `Subject #${id}`
  const today = localISODate()
  if (mode === 'offers') return <section className="table-card teaching-groups" aria-label="Offers">
    {loading ? <p role="status">Loading group data …</p> : <AdminGroupOffers token={token} groups={groups} applications={groupApplications} />}
    {error && <p className="alert error" role="alert">{error}</p>}
  </section>

  if (mode === 'applications') return <section className="table-card teaching-groups" aria-label="Teaching group applications">
    <div className="card-heading"><div><h2>Teaching group applications <span className="teacher-count">{groupApplications.length}</span></h2>
      <p className="muted">Review applications for selected lessons. Create an offer in the Offers section.</p></div>
      <button className="secondary" type="button" disabled={busy || loading} onClick={async () => {
        setBusy(true); try { await reload() } catch (err) { setError(err.message) } finally { setBusy(false) }
      }}>↻ Refresh</button></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {loading ? <p role="status">Loading applications …</p> :
      !groupApplications.length ? <div className="empty">No teaching group applications yet.</div> :
      groupApplications.map((app) => {
        const group = groups.find((item) => item.id === app.group_id)
        return <article className="teaching-group-app-entry admin-group-application-card" key={app.id}>
          <h3>{app.teacher_name || `Teacher #${app.teacher_id}`}</h3>
          <p className="muted">{group?.title || `Group #${app.group_id}`} · {app.unit_ids.length} lesson(s) · {app.status === 'pending' ? 'Pending' : app.status}</p>
          <ul>{app.unit_ids.map((id) => {
            const unit = group?.units.find((item) => item.id === id)
            return <li key={id}>{unit ? lessonSummary(unit, subjectName) : `Lesson #${id}`}</li>
          })}</ul>
        </article>
      })}
  </section>

  return <section id="teaching-units" className="table-card teaching-groups" aria-label="Teaching Groups">
    <div className="card-heading">
      <div><h2>Teaching Groups <span className="teacher-count">{groups.length}</span></h2>
        <p className="muted">Publish several lessons together. Individual requests are managed separately.</p>
      </div>
      <div className="teaching-group-toolbar">
        <button type="button" className="secondary" disabled={busy || loading}
          onClick={async () => {
            setBusy(true)
            setError('')
            try { await reload() } catch (err) { setError(err.message) } finally { setBusy(false) }
          }}>↻ Refresh groups</button>
        <button type="button" className="primary" disabled={busy}
          onClick={() => { setShowCreate((value) => !value); setError(''); setNotice('') }}>
          {showCreate ? 'Close form' : '＋ New teaching group'}
        </button>
      </div>
    </div>
    {notice && <p role="status" className="alert success">{notice}</p>}
    {error && <p role="alert" className="alert error">{error}</p>}
    {showCreate && <form className="teaching-group-form" onSubmit={create}>
      <div className="teaching-group-basics">
        <label>Group title
          <input value={title} maxLength="160" onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Tuesday morning cover" required />
        </label>
        <label>General note (optional)
          <textarea rows="2" maxLength="1000" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="teaching-unit-heading"><h3>Lessons <span className="teacher-count">{units.length}</span></h3>
        <button className="secondary" type="button" disabled={busy || units.length >= 20} onClick={addUnit}>＋ Add lesson</button>
      </div>
      {units.map((unit, index) => {
        const level = unit.grade_level.startsWith('KG') ? 'kg' : 'primary'
        return <div className="teaching-unit-editor" key={unit.key}>
          <div className="teaching-unit-editor-title"><strong>Lesson {index + 1}</strong>
            <button type="button" className="ghost" disabled={busy || units.length === 1}
              onClick={() => setUnits((previous) => previous.filter((item) => item.key !== unit.key))}>Remove</button>
          </div>
          <div className="teaching-unit-fields">
            <label>Date<input type="date" min={today} value={unit.date}
              onChange={(e) => edit(index, 'date', e.target.value)} required /></label>
            <label>Class<select value={unit.grade_level}
              onChange={(e) => edit(index, 'grade_level', e.target.value)} required>
                <option value="">Select class</option>{grades.map((grade) =>
                  <option value={grade} key={grade}>{grade}</option>)}
              </select></label>
            <label>Subject<select value={unit.subject_id}
              onChange={(e) => edit(index, 'subject_id', e.target.value)} required>
                <option value="">Select subject</option>{subjects.filter((subject) => subject.level === level).map((subject) =>
                  <option value={subject.id} key={subject.id}>{subject.name}</option>)}
              </select></label>
            <label>Start<input type="time" value={unit.start_time}
              onChange={(e) => edit(index, 'start_time', e.target.value)} required /></label>
            <label>End<input type="time" value={unit.end_time}
              onChange={(e) => edit(index, 'end_time', e.target.value)} required /></label>
            <label className="teaching-unit-note">Note (optional)<input maxLength="1000" value={unit.note}
              onChange={(e) => edit(index, 'note', e.target.value)} /></label>
          </div>
        </div>
      })}
      <div className="form-actions">
        <button type="button" className="secondary" onClick={() => setShowCreate(false)} disabled={busy}>Cancel</button>
        <button type="submit" className="primary" disabled={busy || !subjects.length || !grades.length}>
          {busy ? 'Saving …' : 'Create teaching group →'}
        </button>
      </div>
    </form>}
    {loading ? <p className="muted" role="status">Teaching Groups werden geladen …</p>
      : groups.length ? <div className="teaching-group-list">{groups.map((group) => <article className="teaching-group-item admin-compact-group" key={group.id}>
        <div className="teaching-group-item-header">
          <div><h3>{group.title}</h3><p className="muted">{group.units.length} Lesson(en) · {group.school_name || 'School'}</p>
            <p className="teaching-group-progress">{summarizeUnitStatuses(group.units).filled} of {group.units.length} Lessons filled · {summarizeUnitStatuses(group.units).open} open</p>
            {group.note && <p className="muted">{group.note}</p>}
          </div>
          <div className="teaching-group-item-actions"><span className={'status ' + (group.status === 'open' ? 'open' : 'closed')}>
            {group.status === 'open' ? 'Open' : 'Closed'}</span>
            {group.status === 'open' && <button className="secondary" disabled={busy}
              onClick={() => closeGroup(group.id)}>Close group</button>}
          </div>
        </div>
        <details className="admin-group-details"><summary>View lessons and applications</summary>
        <ol className="teaching-unit-list teaching-status-list">{group.units.map((unit) => <li key={unit.id}><span>{lessonSummary(unit, subjectName)}</span><span className={`status ${unit.status}`}>{teachingUnitStatusLabel(unit.status)}</span></li>)}</ol>
        <div className="teaching-group-applications"><h4>Group applications · {groupApplications.filter((app) => app.group_id === group.id).length}</h4>
          {groupApplications.filter((app) => app.group_id === group.id).map((app) => <div key={app.id} className="teaching-group-app-entry">
            <strong>{app.teacher_name || 'Teacher #' + app.teacher_id}</strong> · {app.unit_ids.length} Lesson(en) · {app.status === 'pending' ? 'Pending' : app.status}
            <ul>{app.unit_ids.map((unitId) => {
              const unit = group.units.find((item) => item.id === unitId)
              return <li key={unitId}>{unit ? lessonSummary(unit, subjectName) : 'Lesson #' + unitId}</li>
            })}</ul>
          </div>)}
          {!groupApplications.some((app) => app.group_id === group.id) && <p className="muted">Noch keine Group applications.</p>}
        </div>
        </details>
      </article>)}</div>
        : <div className="empty">Noch keine Teaching Groups erfasst.</div>}
  </section>
}
