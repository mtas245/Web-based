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

export default function TeacherTeachingGroups({ token, subjects, applicationsOnly = false, refreshKey = 0 }) {
  const [groups, setGroups] = useState([])
  const [applications, setApplications] = useState([])
  const [scopes, setScopes] = useState([])
  const [offers, setOffers] = useState([])
  const [selection, setSelection] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    const [available, mine, profile, myOffers] = await Promise.all([
      apiRequest('/assignment-groups/open', { token }),
      apiRequest('/assignment-groups/applications/my', { token }),
      apiRequest('/verification/me', { token }),
      apiRequest('/assignment-groups/offers/my', { token }),
    ])
    setGroups(available)
    setApplications(mine)
    setScopes(profile.verified_scopes || [])
    setOffers(myOffers)
  }

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest('/assignment-groups/open', { token }),
      apiRequest('/assignment-groups/applications/my', { token }),
      apiRequest('/verification/me', { token }),
      apiRequest('/assignment-groups/offers/my', { token }),
    ]).then(([available, mine, profile, myOffers]) => {
      if (!active) return
      setGroups(available)
      setApplications(mine)
      setScopes(profile.verified_scopes || [])
      setOffers(myOffers)
    }).catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, refreshKey])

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
  const latestOfferByApplication = new Map(offers.map((offer) => [offer.application_id, offer]))
  const offerStatusLabel = {
    offered: 'Offer awaiting response',
    accepted: 'Assignment confirmed',
    declined: 'Offer declined',
    cancelled: 'Offer withdrawn',
    assignment_cancelled: 'Assignment cancelled',
  }

  return <section className="table-card teacher-group-preview" aria-label={applicationsOnly ? "My teaching-group applications" : "Teaching groups"}>
    <div className="card-heading"><div>
      <h2>{applicationsOnly ? "Teaching-group applications" : "Teaching groups"} <span className="teacher-count">{applicationsOnly ? applications.length : groups.length}</span></h2>
      <p className="muted">{applicationsOnly ? "Track applications for selected lessons in teaching groups." : "Select lessons that match your verified qualifications. Applying does not confirm an assignment."}</p>
    </div></div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {notice && <p role="status" className="alert success">{notice}</p>}
    {applicationsOnly ? (loading ? <p role="status" className="muted">Loading applications …</p> : null) :
      loading ? <p role="status" className="muted">Loading teaching groups …</p>
      : !groups.length ? <div className="empty">No open teaching groups are available.</div>
        : groups.map((group) => {
          const application = applied.get(group.id)
          const offer = application ? latestOfferByApplication.get(application.id) : null
          const selected = selection[group.id] || []
          const openLessons = group.units.filter((unit) => unit.status === 'open').length
          const appliedLessons = group.units.filter((unit) => application?.unit_ids.includes(unit.id)).length
          return <article key={group.id} className="teaching-group-item">
            <div className="teaching-group-item-header"><div>
              <h3>{group.title}</h3>
              <div className="teaching-group-meta"><span>{group.school_name || 'School'}</span><span className="teaching-open-count">{openLessons} open {openLessons === 1 ? 'lesson' : 'lessons'}</span>{appliedLessons > 0 && <span className="teaching-application-count">{appliedLessons} already applied for</span>}</div>
              {group.note && <p className="teaching-group-description">{group.note}</p>}
            </div>
              {application && <span className={'status ' + (offer?.status === 'accepted' ? 'filled' : offer?.status === 'assignment_cancelled' ? 'closed' : 'open')}>{offer ? offerStatusLabel[offer.status] || offer.status : 'Application pending'}</span>}
            </div>
            <div className="teaching-app-unit-list" role="group" aria-label={`Lessons in ${group.title}`}>
              {group.units.map((unit) => {
                const eligible = hasVerifiedLessonScope(unit, scopes)
                const previouslySelected = application?.unit_ids.includes(unit.id)
                const historic = previouslySelected && offer?.status === 'assignment_cancelled'
                return <label key={unit.id} className={'teaching-app-unit ' + (!eligible ? 'ineligible' : '')}>
                  {application ? <span className={'lesson-applied-indicator' + (previouslySelected ? '' : ' empty')} aria-hidden="true">{previouslySelected ? '✓' : ''}</span> :
                    <input type="checkbox" checked={selected.includes(unit.id)}
                      disabled={busy || !eligible}
                      onChange={() => toggle(group.id, unit.id)} />}
                  <LessonDetails unit={unit} subjectName={subjectName} />
                  <small className={'lesson-state ' + (historic ? 'unavailable' : previouslySelected ? 'applied' : eligible ? 'eligible' : 'unavailable')}>{historic ? 'Previously applied' : previouslySelected ? 'Applied' : eligible ? 'Eligible' : 'Not qualified'}</small>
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
    {applicationsOnly && (loading ? null : !applications.length
      ? <div className="teacher-applications-empty">
          <strong>No teaching-group applications yet</strong>
          <p>When you apply for lessons in a teaching group, you can track your application and any offer here.</p>
        </div>
      : <div className="teacher-application-list">{applications.map((app) => {
          const group = groups.find((item) => item.id === app.group_id)
          const offer = latestOfferByApplication.get(app.id)
          const lessonList = app.unit_ids.map((id) =>
            group?.units.find((unit) => unit.id === id) || offer?.units?.find((unit) => unit.id === id))
          const offerLabel = offer ? offerStatusLabel[offer.status] || offer.status : null
          return <article className="teacher-application-card" key={app.id}>
            <div className="teacher-application-header">
              <div className="teacher-application-heading">
                <span className="teacher-application-eyebrow">TEACHING-GROUP APPLICATION</span>
                <h3>{group?.title || `Teaching group #${app.group_id}`}</h3>
                {group?.school_name && <p className="teacher-application-school">{group.school_name}</p>}
              </div>
              <div className="teacher-application-statuses">
                <span className="teacher-application-badge">{app.status === 'pending' ? 'Application pending' : `Application ${app.status}`}</span>
                {offer && <span className={'teacher-application-badge ' + (offer.status === 'assignment_cancelled' || offer.status === 'cancelled' ? 'cancelled' : offer.status === 'accepted' ? 'confirmed' : '')}>{offerLabel}</span>}
              </div>
            </div>
            <div className="teacher-application-lesson-count">{app.unit_ids.length} {app.unit_ids.length === 1 ? 'lesson' : 'lessons'} requested</div>
            <div className="teacher-application-lessons">
              {app.unit_ids.map((id, index) => <div className="teacher-application-lesson" key={id}>
                {lessonList[index] ? <LessonDetails unit={lessonList[index]} subjectName={subjectName} /> : <strong>Lesson #{id}</strong>}
              </div>)}
            </div>
            <p className="teacher-application-guidance">{offer?.status === 'assignment_cancelled'
              ? 'Your confirmed assignment was cancelled by the school. The cancellation details are available under My offers.'
              : offer?.status === 'offered'
                ? 'You have an offer awaiting your response. Open My offers to accept or decline it.'
                : offer?.status === 'accepted'
                  ? 'You accepted this offer. Your lessons are confirmed.'
                  : offer?.status === 'declined'
                    ? 'You declined the offer. The application history remains available.'
                    : offer?.status === 'cancelled'
                      ? 'The school withdrew its offer. Your application remains on record.'
                      : 'Your application has been submitted. You will see an offer here when a school responds.'}</p>
          </article>
        })}</div>)}
  </section>
}
