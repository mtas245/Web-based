import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'

/** An offer becomes binding only after teacher acceptance. */
export default function TeacherGroupOffers({ token, subjects, initialFilter = 'all' }) {
  const [offers, setOffers] = useState([])
  const [statusFilter, setStatusFilter] = useState(initialFilter)
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function reload() {
    const [myOffers, available] = await Promise.all([
      apiRequest('/assignment-groups/offers/my', { token }),
      apiRequest('/assignment-groups/open', { token }),
    ])
    setOffers(myOffers)
    setGroups(available)
  }

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest('/assignment-groups/offers/my', { token }),
      apiRequest('/assignment-groups/open', { token }),
    ]).then(([myOffers, available]) => {
      if (!active) return
      setOffers(myOffers)
      setGroups(available)
    }).catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  async function respond(offerId, action) {
    if (action === 'accept' &&
        !window.confirm('Accept these lessons as a confirmed assignment?')) return
    setBusyId(offerId)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/offers/${offerId}/${action}`, {
        token, method: 'POST', body: JSON.stringify({ expected_version: offerId && offers.find((item) => item.id === offerId)?.version }),
      })
      await reload()
      setNotice(action === 'accept'
        ? 'Offer accepted. Your lessons are now confirmed.'
        : 'Offer declined.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  const getSubject = (id) => subjects.find((s) => s.id === id)?.name || `Subject #${id}`
  const visibleOffers = statusFilter === 'all' ? offers : offers.filter((offer) => offer.status === statusFilter)
  const statusText = { offered: 'Awaiting your response', accepted: 'Accepted', declined: 'Declined', cancelled: 'No longer available', assignment_cancelled: 'Confirmed assignment cancelled' }
  return <section className="table-card teacher-group-offers" aria-label="My teaching offers">
    <div className="card-heading"><div>
      <h2>My teaching offers <span className="teacher-count">{offers.length}</span></h2>
      <p className="muted">An offer becomes binding only after you accept it. Check the lesson times first.</p>
    </div><button type="button" className="secondary" disabled={busyId !== null || loading}
      onClick={async () => {
        setError('')
        try { await reload() } catch (err) { setError(err.message) }
      }}>↻ Refresh</button></div>
    <div className="teacher-smart-focus">
      <label htmlFor="teacher-offer-status-filter">Show offers</label>
      <select id="teacher-offer-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
        <option value="all">All offers</option>
        <option value="offered">Awaiting my reply</option>
        <option value="accepted">Confirmed assignments</option>
        <option value="assignment_cancelled">Cancelled assignments</option>
        <option value="declined">Declined offers</option>
        <option value="cancelled">Withdrawn offers</option>
      </select>
      {statusFilter !== 'all' && <button type="button" onClick={() => setStatusFilter('all')}>Clear filter</button>}
    </div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p className="alert success" role="status">{notice}</p>}
    {loading ? <p role="status">Loading offers …</p>
      : !visibleOffers.length ? <div className="empty">{statusFilter === 'all' ? 'You have not received any offers yet.' : 'No offers match this filter.'}</div>
        : visibleOffers.map((offer) => {
          const group = groups.find((item) => item.id === offer.group_id)
          return <article className="teaching-offer-card" key={offer.id}>
            <div className="teaching-group-item-header">
              <h3>Offer #{offer.id} · Version {offer.version} · {group?.title || `Group #${offer.group_id}`}</h3>
              <span className={'status ' + (offer.status === 'accepted' ? 'filled' : 'open')}>
                {statusText[offer.status] || offer.status}
              </span>
            </div>
            {offer.note && <p className="muted">{offer.note}</p>}
            {offer.assignment_cancellation && <p className="alert" role="status">Cancelled by the school: {offer.assignment_cancellation.reason}</p>}
            <ul>{offer.unit_ids.map((unitId) => {
              const unit = offer.units?.find((entry) => entry.id === unitId)
              return <li key={unitId}>{unit
                ? `${unit.date} · ${unit.start_time.slice(0,5)}–${unit.end_time.slice(0,5)} · ${unit.grade_level} · ${getSubject(unit.subject_id)}`
                : `Lesson #${unitId}`}
              </li>
            })}</ul>
            {offer.history?.length > 0 && <details className="teaching-offer-history">
              <summary>Previous offer versions ({offer.history.length})</summary>
              <ol>{offer.history.map((previous) => <li key={previous.version}>
                Version {previous.version} · {previous.status === 'declined' ? 'Declined' : previous.status === 'cancelled' ? 'Withdrawn' : previous.status} · {previous.unit_ids.length} lesson(s)
                {previous.note && <span> · {previous.note}</span>}
                <ul>{(previous.units || []).map((unit) => <li key={unit.id}>
                  {unit.date} · {unit.start_time.slice(0,5)}–{unit.end_time.slice(0,5)} · {unit.grade_level} · {getSubject(unit.subject_id)}
                </li>)}</ul>
              </li>)}</ol>
            </details>}
            {offer.status === 'offered' && <div className="teaching-offer-actions">
              <button type="button" className="primary" disabled={busyId !== null}
                onClick={() => respond(offer.id, 'accept')}>
                {busyId === offer.id ? 'Processing …' : 'Accept offer'}
              </button>
              <button type="button" className="secondary" disabled={busyId !== null}
                onClick={() => respond(offer.id, 'decline')}>Decline</button>
            </div>}
          </article>
        })}
  </section>
}
