import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'

function OfferLesson({ unit }) {
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${unit.date}T12:00:00`))
  return <div className="admin-offer-lesson">
    <strong>Class {unit.grade_level}</strong>
    <span>{date} · {unit.start_time.slice(0, 5)}–{unit.end_time.slice(0, 5)}</span>
  </div>
}

/** School admins can offer any nonempty subset of an existing application. */
export default function AdminGroupOffers({ token, groups, applications, initialFilter = 'all' }) {
  const [offers, setOffers] = useState([])
  const [statusFilter, setStatusFilter] = useState(initialFilter)
  const [selections, setSelections] = useState({})
  const [notes, setNotes] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [cancellationId, setCancellationId] = useState(null)
  const [cancellationReason, setCancellationReason] = useState('')

  async function reload() {
    const result = await apiRequest('/assignment-groups/offers/school', { token })
    setOffers(result)
  }
  useEffect(() => {
    let active = true
    apiRequest('/assignment-groups/offers/school', { token })
      .then((result) => { if (active) setOffers(result) })
      .catch((err) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [token])

  function chosenFor(application) {
    const group = groups.find((item) => item.id === application.group_id)
    const openIds = new Set(group?.units.filter((unit) => unit.status === 'open').map((unit) => unit.id) || [])
    return (selections[application.id] ?? application.unit_ids).filter((id) => openIds.has(id))
  }

  function toggle(application, unitId) {
    const current = chosenFor(application)
    setSelections((previous) => ({
      ...previous,
      [application.id]: current.includes(unitId)
        ? current.filter((id) => id !== unitId) : [...current, unitId],
    }))
    setError('')
  }

  async function create(application) {
    const unitIds = chosenFor(application)
    if (!unitIds.length) { setError('Select at least one lesson for this offer.'); return }
    if (!window.confirm('Send this offer for the selected lessons to the teacher?')) return
    setBusyId(application.id)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/applications/${application.id}/offer`, {
        token, method: 'POST',
        body: JSON.stringify({ unit_ids: unitIds, note: notes[application.id]?.trim() || null }),
      })
      await reload()
      setNotice('The partial offer has been sent to the teacher.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  async function cancel(offer) {
    if (!window.confirm('Withdraw this pending offer? The teacher will no longer be able to accept it.')) return
    setBusyId(offer.application_id)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/offers/${offer.id}/cancel`, {
        token, method: 'POST',
      })
      await reload()
      setNotice('The pending offer has been withdrawn. Confirmed assignments remain unchanged.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  async function cancelAccepted(offer) {
    const reason = cancellationReason.trim()
    if (reason.length < 10 || reason.length > 1000) {
      setError('Please enter a cancellation reason between 10 and 1000 characters.')
      return
    }
    setBusyId(offer.application_id)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/offers/${offer.id}/cancel-accepted`, {
        token, method: 'POST', body: JSON.stringify({ reason: reason.trim() }),
      })
      await reload()
      setNotice('The confirmed assignment was cancelled and recorded. The affected lessons are available again.')
      setCancellationId(null)
      setCancellationReason('')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  const filteredApplications = applications.filter((application) => {
    if (statusFilter === 'all') return true
    const offer = offers.find((item) => item.application_id === application.id)
    return offer?.status === statusFilter
  })
  const label = { offered: 'Offered', accepted: 'Accepted', declined: 'Declined', cancelled: 'Withdrawn', assignment_cancelled: 'Assignment cancelled' }
  return <div className="teaching-offer-admin">
    <div className="teaching-unit-heading">
      <h3>Partial offers</h3>
      <button type="button" className="secondary" disabled={busyId !== null}
        onClick={async () => {
          setError('')
          try { await reload() } catch (err) { setError(err.message) }
        }}><span className="refresh-symbol" aria-hidden="true">↻</span> Refresh offers</button>
    </div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p className="alert success" role="status">{notice}</p>}
    <div className="school-smart-filter">
      <label htmlFor="school-offer-filter">Show</label>
      <select id="school-offer-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
        <option value="all">All offers and applications</option>
        <option value="offered">Awaiting teacher reply</option>
        <option value="accepted">Confirmed offers</option>
        <option value="assignment_cancelled">Cancelled assignments</option>
        <option value="declined">Declined offers</option>
        <option value="cancelled">Withdrawn offers</option>
      </select>
      {statusFilter !== 'all' && <button type="button" className="school-filter-clear" onClick={() => setStatusFilter('all')}>Clear filter</button>}
    </div>
    {!filteredApplications.length && <p className="school-filter-empty">{statusFilter === 'all' ? 'No teaching-group applications yet.' : 'No offers match this filter.'}</p>}
    {filteredApplications.map((application) => {
      const existing = offers.find((offer) => offer.application_id === application.id)
      const group = groups.find((item) => item.id === application.group_id)
      return <article className="teaching-offer-card" key={application.id}>
        <div className="teaching-group-item-header">
          <div className="admin-offer-heading">
            <span className="admin-offer-eyebrow">TEACHER · {application.teacher_name}</span>
            <h4>{group?.title || `Group #${application.group_id}`}</h4>
            <p>{application.unit_ids.length} {application.unit_ids.length === 1 ? 'lesson' : 'lessons'} applied for</p>
          </div>
          {existing && <span className={'status ' + (existing.status === 'accepted' ? 'filled' : existing.status === 'assignment_cancelled' || existing.status === 'cancelled' ? 'closed' : 'open')}>
            {label[existing.status] || existing.status}
          </span>}
        </div>
        {existing && <div className="teaching-existing-offer">
              <div className="admin-offer-metadata">
                <span>Offer #{existing.id}</span>
                <span>Version {existing.version}</span>
                <span>{existing.unit_ids.length} {existing.unit_ids.length === 1 ? 'lesson' : 'lessons'} offered</span>
              </div>
              <div className="admin-offer-lessons">{(existing.units || []).map((unit) => <OfferLesson key={unit.id} unit={unit} />)}</div>
              {existing.history?.length > 0 && <details className="teaching-offer-history">
                <summary>Previous offer versions ({existing.history.length})</summary>
                <ol>{existing.history.map((item) => <li key={item.version}>
                  Version {item.version} · {label[item.status] || item.status} · {item.unit_ids.length} lesson(s)
                  {item.note && <span> · {item.note}</span>}
                  <ul>{(item.units || []).map((unit) => <li key={unit.id}>
                    {unit.date} · {unit.start_time.slice(0,5)}–{unit.end_time.slice(0,5)} · {unit.grade_level}
                  </li>)}</ul>
                </li>)}</ol>
              </details>}
              {existing.assignment_cancellation && <div className="admin-offer-cancellation">
                <strong>Assignment cancellation recorded</strong>
                <p>{existing.assignment_cancellation.reason}</p>
              </div>}
              {existing.status === 'accepted' && <>
                <button type="button" className="secondary admin-offer-danger"
                  disabled={busyId !== null}
                  aria-expanded={cancellationId === existing.id}
                  onClick={() => { setError(''); setCancellationReason(''); setCancellationId(cancellationId === existing.id ? null : existing.id) }}>
                  {cancellationId === existing.id ? 'Close cancellation form' : 'Cancel confirmed assignment'}
                </button>
                {cancellationId === existing.id && <div className="admin-cancel-confirmation">
                  <h5>Cancel this confirmed assignment?</h5>
                  <p>This will release all {existing.unit_ids.length} confirmed {existing.unit_ids.length === 1 ? 'lesson' : 'lessons'} in this offer. The cancellation is recorded and cannot be undone.</p>
                  <label htmlFor={`cancellation-reason-${existing.id}`}>Reason for cancellation <span>(10–1000 characters)</span></label>
                  <textarea id={`cancellation-reason-${existing.id}`} rows={3} maxLength={1000} minLength={10}
                    value={cancellationReason} disabled={busyId !== null}
                    onChange={(event) => setCancellationReason(event.target.value)}
                    placeholder="Explain why this assignment must be cancelled…" />
                  <div className="admin-cancel-actions">
                    <button type="button" className="secondary" disabled={busyId !== null}
                      onClick={() => { setCancellationId(null); setCancellationReason(''); setError('') }}>Keep assignment</button>
                    <button type="button" className="admin-cancel-submit"
                      disabled={busyId !== null || cancellationReason.trim().length < 10}
                      onClick={() => cancelAccepted(existing)}>
                      {busyId === existing.application_id ? 'Cancelling …' : 'Confirm cancellation'}
                    </button>
                  </div>
                </div>}
              </>}
              {existing.status === 'offered' && <button type="button" className="secondary admin-offer-danger" disabled={busyId !== null}
                onClick={() => cancel(existing)}>
                {busyId === existing.application_id ? 'Withdrawing …' : 'Withdraw pending offer'}
              </button>}
            </div>}
        {application.status === 'pending' && group?.status === 'open' &&
            (!existing || existing.status === 'declined' || existing.status === 'cancelled')
            ? <>
              <p className="muted">{existing ? 'The previous offer was declined or withdrawn. Select eligible lessons for a revised offer.' : 'Select the lessons you want to offer:'}</p>
              <div className="teaching-app-unit-list">
                {application.unit_ids.map((id) => {
                  const unit = group.units.find((entry) => entry.id === id)
                  const available = unit?.status === 'open'
                  return <label key={id} className={'teaching-app-unit ' + (!available ? 'ineligible' : '')}>
                    <input type="checkbox" disabled={busyId !== null || !available}
                      checked={available && chosenFor(application).includes(id)}
                      onChange={() => toggle(application, id)}/>
                    <span>{unit
                      ? `${unit.date} · ${unit.start_time.slice(0,5)}–${unit.end_time.slice(0,5)} · ${unit.grade_level}`
                      : `Lesson #${id}`}</span>
                    <small>{available ? 'Selected' : 'Unavailable'}</small>
                  </label>
                })}
              </div>
              <label className="teaching-offer-note">Message to teacher (optional)
                <textarea maxLength="1000" rows="2" value={notes[application.id] || ''}
                  onChange={(e) => setNotes((old) => ({ ...old, [application.id]: e.target.value }))}/>
              </label>
              <button className="primary" disabled={busyId !== null || !chosenFor(application).length}
                onClick={() => create(application)}>
                {busyId === application.id ? 'Sending …' : existing ? 'Send revised offer →' : 'Send partial offer →'}
              </button>
            </>
            : !existing && <p className="muted">No offer can currently be made for this application.</p>}
      </article>
    })}
  </div>
}
