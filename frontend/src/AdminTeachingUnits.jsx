import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import AdminGroupOffers from './AdminGroupOffers'
import { blankTeachingUnit, validateTeachingUnitGroup, localISODate, summarizeUnitStatuses, teachingUnitStatusLabel } from './teaching-unit-utils'
import './teaching-units.css'

function lessonSummary(unit, nameOf) {
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${unit.date}T12:00:00`))
  return `${nameOf(unit.subject_id)} · ${date} · ${unit.start_time.slice(0, 5)}–${unit.end_time.slice(0, 5)} · Class ${unit.grade_level}`
}

function AdminLessonDetails({ unit, subjectName }) {
  const formattedDate = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date(`${unit.date}T12:00:00`))
  return <span className="admin-lesson-details">
    <strong>{subjectName(unit.subject_id)}</strong>
    <span className="admin-lesson-meta"><span>{formattedDate}</span><span>{unit.start_time.slice(0, 5)}–{unit.end_time.slice(0, 5)}</span><span>Class {unit.grade_level}</span></span>
  </span>
}

export default function AdminTeachingUnits({ token, grades, subjects, mode = 'groups', initialFilter = 'all' }) {
  const [groups, setGroups] = useState([])
  const [groupApplications, setGroupApplications] = useState([])
  const [schoolOffers, setSchoolOffers] = useState([])
  const [filter, setFilter] = useState(initialFilter)
  const [showCreate, setShowCreate] = useState(false)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [units, setUnits] = useState([blankTeachingUnit()])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)

  async function reload() {
    const [response, applications, offers] = await Promise.all([
      apiRequest('/assignment-groups/', { token }),
      apiRequest('/assignment-groups/applications/school', { token }),
      apiRequest('/assignment-groups/offers/school', { token }),
    ])
    setGroups(response)
    setGroupApplications(applications)
    setSchoolOffers(offers)
    return response
  }

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest('/assignment-groups/', { token }),
      apiRequest('/assignment-groups/applications/school', { token }),
      apiRequest('/assignment-groups/offers/school', { token }),
    ]).then(([result, applications, offers]) => {
      if (!active) return
      setGroups(result)
      setGroupApplications(applications)
      setSchoolOffers(offers)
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
  const filteredGroups = filter === 'open' || filter === 'filled'
    ? groups.filter((group) => group.units.some((unit) => unit.status === filter))
    : groups
  const filteredApplications = filter === 'pending'
    ? groupApplications.filter((app) => app.status === 'pending')
    : groupApplications
  const filterControl = (items) => <div className="school-smart-filter">
    <label htmlFor={`school-filter-${mode}`}>Show</label>
    <select id={`school-filter-${mode}`} value={filter} onChange={(event) => setFilter(event.target.value)}>
      {items.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>
    {filter !== 'all' && <button type="button" className="school-filter-clear" onClick={() => setFilter('all')}>Clear filter</button>}
  </div>
  if (mode === 'offers') return <section className="table-card teaching-groups" aria-label="Offers">
    {loading ? <p role="status">Loading group data …</p> : <AdminGroupOffers token={token} groups={groups} applications={groupApplications} initialFilter={filter} />}
    {error && <p className="alert error" role="alert">{error}</p>}
  </section>

  if (mode === 'applications') return <section className="table-card teaching-groups school-group-applications" aria-label="Teaching group applications">
    <div className="card-heading">
      <div>
        <h2>Teaching group applications <span className="teacher-count">{groupApplications.length}</span></h2>
        <p className="muted">Applications for teaching groups. Review each application and manage its offer in the Offers section.</p>
      </div>
      <button className="secondary school-app-refresh" type="button" disabled={busy || loading} onClick={async () => {
        setBusy(true); setError(''); try { await reload() } catch (err) { setError(err.message) } finally { setBusy(false) }
      }}><span className="refresh-symbol" aria-hidden="true">↻</span> Refresh applications</button>
    </div>
    {filterControl([{value:'all',label:'All group applications'},{value:'pending',label:'Pending applications'}])}
    {error && <p role="alert" className="alert error">{error}</p>}
    {loading ? <p role="status">Loading applications …</p>
      : !filteredApplications.length ? <div className="empty">{filter === 'pending' ? 'No pending teaching-group applications.' : 'No teaching-group applications yet.'}</div>
      : <div className="school-group-application-list">{filteredApplications.map((app) => {
        const group = groups.find((item) => item.id === app.group_id)
        const offer = schoolOffers.find((item) => item.application_id === app.id)
        const offerStatuses = {
          offered: 'Awaiting teacher response', accepted: 'Assignment confirmed',
          declined: 'Offer declined', cancelled: 'Offer withdrawn',
          assignment_cancelled: 'Assignment cancelled',
        }
        return <article className="school-group-application-card" key={app.id}>
          <div className="school-application-card-top">
            <div>
              <span className="school-application-eyebrow">SUBSTITUTE TEACHER</span>
              <h3>{app.teacher_name || `Teacher #${app.teacher_id}`}</h3>
              <p className="school-application-group-name">{group?.title || `Group #${app.group_id}`}</p>
            </div>
            <div className="school-application-badges">
              <span className="school-application-badge">{app.status === 'pending' ? 'Application pending' : `Application ${app.status}`}</span>
              {offer && <span className={'school-application-badge ' + (offer.status === 'accepted' ? 'confirmed' : offer.status === 'assignment_cancelled' ? 'cancelled' : '')}>
                {offerStatuses[offer.status] || offer.status}
              </span>}
            </div>
          </div>
          <div className="school-application-lessons-heading">{app.unit_ids.length} {app.unit_ids.length === 1 ? 'lesson' : 'lessons'} requested</div>
          <div className="school-application-lesson-list">
            {app.unit_ids.map((id) => {
              const unit = group?.units.find((item) => item.id === id)
              return unit ? <div className="school-application-lesson" key={id}>
                <AdminLessonDetails unit={unit} subjectName={subjectName}/>
                <span className={`status ${unit.status}`}>{teachingUnitStatusLabel(unit.status)}</span>
              </div> : <div className="school-application-lesson" key={id}>Lesson #{id}</div>
            })}
          </div>
          <p className="school-application-next-step">{offer?.status === 'assignment_cancelled'
            ? 'The confirmed assignment was cancelled. Its history is available under Offers.'
            : offer?.status === 'offered'
              ? 'An offer has been sent. Waiting for the teacher to respond.'
              : offer?.status === 'accepted'
                ? 'The teacher accepted the offer. These lessons are confirmed.'
                : 'Open Offers to review available actions for this application.'}</p>
        </article>
      })}</div>}
  </section>

  return <section id="teaching-units" className="table-card teaching-groups" aria-label="Teaching Groups">
    <div className="card-heading">
      <div><h2>Teaching Groups <span className="teacher-count">{groups.length}</span></h2>
        <p className="muted">Organise multiple lessons in one group and track coverage in one place.</p>
      </div>
      <div className="teaching-group-toolbar">
        <button type="button" className="secondary" disabled={busy || loading}
          onClick={async () => {
            setBusy(true)
            setError('')
            try { await reload() } catch (err) { setError(err.message) } finally { setBusy(false) }
          }}><span className="refresh-symbol" aria-hidden="true">↻</span> Refresh groups</button>
        <button type="button" className="primary" disabled={busy}
          onClick={() => { setShowCreate((value) => !value); setError(''); setNotice('') }}>
          {showCreate ? 'Close form' : '＋ New teaching group'}
        </button>
      </div>
    </div>
    {filterControl([{value:'all',label:'All teaching groups'},{value:'open',label:'Groups with open lessons'},{value:'filled',label:'Groups with filled lessons'}])}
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
    {loading ? <p className="muted" role="status">Loading teaching groups …</p>
      : filteredGroups.length ? <div className="teaching-group-list">{filteredGroups.map((group) => {
        const totals = summarizeUnitStatuses(group.units)
        const applicationsForGroup = groupApplications.filter((app) => app.group_id === group.id)
        const offerByApplication = new Map(schoolOffers.filter((offer) => offer.group_id === group.id).map((offer) => [offer.application_id, offer]))
        return <article className="teaching-group-item admin-compact-group" key={group.id}>
          <div className="teaching-group-item-header">
            <div className="admin-group-overview">
              <h3>{group.title}</h3>
              <div className="admin-group-meta">
                <span>{group.school_name || 'School'}</span>
                <span>{group.units.length} {group.units.length === 1 ? 'lesson' : 'lessons'}</span>
              </div>
              <div className="admin-group-coverage" aria-label={`${totals.filled} filled lessons and ${totals.open} open lessons`}>
                <span className={totals.filled > 0 ? 'has-filled' : ''}>{totals.filled} filled</span>
                <span>{totals.open} open</span>
              </div>
              {group.note && <p className="admin-group-description">{group.note}</p>}
            </div>
            <div className="teaching-group-item-actions">
              <span className={'status ' + (group.status === 'open' ? 'open' : 'closed')}>{group.status === 'open' ? 'Open' : 'Closed'}</span>
              {group.status === 'open' && <button type="button" className="secondary admin-group-close" disabled={busy}
                onClick={() => closeGroup(group.id)}>Close group</button>}
            </div>
          </div>
          <details className="admin-group-details">
            <summary><span className="admin-details-label">View lessons and applications</span><span className="admin-details-count">{group.units.length} lessons · {applicationsForGroup.length} applications</span></summary>
            <div className="admin-group-lessons">
              {group.units.filter((unit) => filter !== 'open' && filter !== 'filled' || unit.status === filter).map((unit) => <div className="admin-lesson-row" key={unit.id}>
                <AdminLessonDetails unit={unit} subjectName={subjectName}/>
                <span className={`status ${unit.status}`}>{teachingUnitStatusLabel(unit.status)}</span>
              </div>)}
            </div>
            <div className="teaching-group-applications">
              <h4>Group applications · {applicationsForGroup.length}</h4>
              {applicationsForGroup.map((app) => <div key={app.id} className="teaching-group-app-entry">
                <div className="admin-group-application-heading">
                  <strong>{app.teacher_name || 'Teacher #' + app.teacher_id}</strong>
                  <span className="admin-application-meta">{app.unit_ids.length} {app.unit_ids.length === 1 ? 'lesson' : 'lessons'} requested</span>
                </div>
                <div className="admin-group-application-badges">
                  <span className="admin-group-application-badge">{app.status === 'pending' ? 'Application pending' : `Application ${app.status}`}</span>
                  {offerByApplication.get(app.id) && <span className={'admin-group-application-badge ' + (offerByApplication.get(app.id).status === 'assignment_cancelled' ? 'cancelled' : offerByApplication.get(app.id).status === 'accepted' ? 'confirmed' : '')}>{({
                    offered: 'Offer awaiting teacher response',
                    accepted: 'Assignment confirmed',
                    declined: 'Offer declined',
                    cancelled: 'Offer withdrawn',
                    assignment_cancelled: 'Assignment cancelled',
                  })[offerByApplication.get(app.id).status] || offerByApplication.get(app.id).status}</span>}
                </div>
                <ul>{app.unit_ids.map((unitId) => {
                  const unit = group.units.find((item) => item.id === unitId)
                  return <li key={unitId}>{unit ? lessonSummary(unit, subjectName) : 'Lesson #' + unitId}</li>
                })}</ul>
              </div>)}
              {!applicationsForGroup.length && <p className="muted">No group applications yet.</p>}
            </div>
          </details>
        </article>
      })}</div>
        : <div className="empty">{filter === 'open' ? 'No teaching groups have open lessons.' : filter === 'filled' ? 'No teaching groups have filled lessons.' : 'No teaching groups created yet.'}</div>}
  </section>
}
