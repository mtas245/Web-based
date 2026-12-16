import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'

/** An offer becomes binding only after teacher acceptance. */
export default function TeacherGroupOffers({ token, subjects }) {
  const [offers, setOffers] = useState([])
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
        !window.confirm('Diese Lektionen verbindlich übernehmen?')) return
    setBusyId(offerId)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/offers/${offerId}/${action}`, {
        token, method: 'POST', body: JSON.stringify({ expected_version: offerId && offers.find((item) => item.id === offerId)?.version }),
      })
      await reload()
      setNotice(action === 'accept'
        ? 'Angebot angenommen. Deine Lektionen sind verbindlich bestätigt.'
        : 'Angebot abgelehnt.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  const getSubject = (id) => subjects.find((s) => s.id === id)?.name || `Fach #${id}`
  const statusText = { offered: 'Offen – Antwort erforderlich', accepted: 'Angenommen', declined: 'Abgelehnt', cancelled: 'Nicht mehr verfügbar', assignment_cancelled: 'Bestätigter Einsatz storniert' }
  return <section className="table-card teacher-group-offers" aria-label="Meine Unterrichtsangebote">
    <div className="card-heading"><div>
      <h2>Meine Unterrichtsangebote <span className="teacher-count">{offers.length}</span></h2>
      <p className="muted">Nur eine Annahme macht die Lektionen verbindlich. Prüfe vorher die Uhrzeiten.</p>
    </div><button type="button" className="secondary" disabled={busyId !== null || loading}
      onClick={async () => {
        setError('')
        try { await reload() } catch (err) { setError(err.message) }
      }}>↻ Aktualisieren</button></div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p className="alert success" role="status">{notice}</p>}
    {loading ? <p role="status">Angebote werden geladen …</p>
      : !offers.length ? <p className="muted">Noch keine Angebote erhalten.</p>
        : offers.map((offer) => {
          const group = groups.find((item) => item.id === offer.group_id)
          return <article className="teaching-offer-card" key={offer.id}>
            <div className="teaching-group-item-header">
              <h3>Angebot #{offer.id} · Version {offer.version} · {group?.title || `Gruppe #${offer.group_id}`}</h3>
              <span className={'status ' + (offer.status === 'accepted' ? 'filled' : 'open')}>
                {statusText[offer.status] || offer.status}
              </span>
            </div>
            {offer.note && <p className="muted">{offer.note}</p>}
            {offer.assignment_cancellation && <p className="alert" role="status">Stornierung durch die Schule: {offer.assignment_cancellation.reason}</p>}
            <ul>{offer.unit_ids.map((unitId) => {
              const unit = offer.units?.find((entry) => entry.id === unitId)
              return <li key={unitId}>{unit
                ? `${unit.date} · ${unit.start_time.slice(0,5)}–${unit.end_time.slice(0,5)} · ${unit.grade_level} · ${getSubject(unit.subject_id)}`
                : `Lektion #${unitId}`}
              </li>
            })}</ul>
            {offer.history?.length > 0 && <details className="teaching-offer-history">
              <summary>Frühere Angebotsversionen ({offer.history.length})</summary>
              <ol>{offer.history.map((previous) => <li key={previous.version}>
                Version {previous.version} · {previous.status === 'declined' ? 'Abgelehnt' : previous.status === 'cancelled' ? 'Zurückgezogen' : previous.status} · {previous.unit_ids.length} Lektion(en)
                {previous.note && <span> · {previous.note}</span>}
                <ul>{(previous.units || []).map((unit) => <li key={unit.id}>
                  {unit.date} · {unit.start_time.slice(0,5)}–{unit.end_time.slice(0,5)} · {unit.grade_level} · {getSubject(unit.subject_id)}
                </li>)}</ul>
              </li>)}</ol>
            </details>}
            {offer.status === 'offered' && <div className="teaching-offer-actions">
              <button type="button" className="primary" disabled={busyId !== null}
                onClick={() => respond(offer.id, 'accept')}>
                {busyId === offer.id ? 'Wird verarbeitet …' : 'Angebot annehmen'}
              </button>
              <button type="button" className="secondary" disabled={busyId !== null}
                onClick={() => respond(offer.id, 'decline')}>Ablehnen</button>
            </div>}
          </article>
        })}
  </section>
}
