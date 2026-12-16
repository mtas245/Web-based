import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'

/** School admins can offer any nonempty subset of an existing application. */
export default function AdminGroupOffers({ token, groups, applications }) {
  const [offers, setOffers] = useState([])
  const [selections, setSelections] = useState({})
  const [notes, setNotes] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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
    if (!unitIds.length) { setError('Wähle mindestens eine Lektion für das Angebot aus.'); return }
    if (!window.confirm('Verbindliches Angebot für diese Lektionen an die Lehrperson senden?')) return
    setBusyId(application.id)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/applications/${application.id}/offer`, {
        token, method: 'POST',
        body: JSON.stringify({ unit_ids: unitIds, note: notes[application.id]?.trim() || null }),
      })
      await reload()
      setNotice('Das Teilangebot wurde erstellt und ist für die Lehrperson sichtbar.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  async function cancel(offer) {
    if (!window.confirm('Dieses noch offene Angebot zurückziehen? Die Lehrperson kann es danach nicht mehr annehmen.')) return
    setBusyId(offer.application_id)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/assignment-groups/offers/${offer.id}/cancel`, {
        token, method: 'POST',
      })
      await reload()
      setNotice('Das offene Angebot wurde zurückgezogen. Bereits bestätigte Einsätze bleiben unverändert.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  async function cancelAccepted(offer) {
    if (!window.confirm('Alle bestätigten Lektionen dieses Angebots stornieren? Dies wird protokolliert und kann nicht rückgängig gemacht werden.')) return
    const reason = window.prompt('Begründung der Stornierung (mindestens 10 Zeichen):')
    if (reason === null) return
    if (reason.trim().length < 10 || reason.trim().length > 1000) {
      setError('Bitte eine Begründung mit 10 bis 1000 Zeichen eingeben.')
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
      setNotice('Der bestätigte Einsatz wurde storniert und protokolliert. Bitte Gruppen aktualisieren.')
    } catch (err) { setError(err.message) }
    finally { setBusyId(null) }
  }

  const label = { offered: 'Angeboten', accepted: 'Angenommen', declined: 'Abgelehnt', cancelled: 'Zurückgezogen', assignment_cancelled: 'Einsatz storniert' }
  return <div className="teaching-offer-admin">
    <div className="teaching-unit-heading">
      <h3>Teilangebote</h3>
      <button type="button" className="secondary" disabled={busyId !== null}
        onClick={async () => {
          setError('')
          try { await reload() } catch (err) { setError(err.message) }
        }}>↻ Angebote aktualisieren</button>
    </div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p className="alert success" role="status">{notice}</p>}
    {!applications.length && <p className="muted">Noch keine Teilbewerbungen vorhanden.</p>}
    {applications.map((application) => {
      const existing = offers.find((offer) => offer.application_id === application.id)
      const group = groups.find((item) => item.id === application.group_id)
      return <article className="teaching-offer-card" key={application.id}>
        <div className="teaching-group-item-header">
          <div>
            <h4>{application.teacher_name} · {group?.title || `Gruppe #${application.group_id}`}</h4>
            <p className="muted">{application.unit_ids.length} beworbene Lektion(en)</p>
          </div>
          {existing && <span className={'status ' + (existing.status === 'accepted' ? 'filled' : 'open')}>
            {label[existing.status] || existing.status}
          </span>}
        </div>
        {existing && <div className="teaching-existing-offer">
              <p className="muted">Angebot #{existing.id} · Version {existing.version} · {existing.unit_ids.length} angebotene Lektion(en). {existing.status === 'accepted' ? 'Die Lektionen sind verbindlich besetzt.' : 'Antwortstatus siehe oben.'}</p>
              <ul className="teaching-offered-units">{(existing.units || []).map((unit) => <li key={unit.id}>
                {unit.date} · {unit.start_time.slice(0,5)}–{unit.end_time.slice(0,5)} · {unit.grade_level}
              </li>)}</ul>
              {existing.history?.length > 0 && <details className="teaching-offer-history">
                <summary>Frühere Angebotsversionen ({existing.history.length})</summary>
                <ol>{existing.history.map((item) => <li key={item.version}>
                  Version {item.version} · {label[item.status] || item.status} · {item.unit_ids.length} Lektion(en)
                  {item.note && <span> · {item.note}</span>}
                  <ul>{(item.units || []).map((unit) => <li key={unit.id}>
                    {unit.date} · {unit.start_time.slice(0,5)}–{unit.end_time.slice(0,5)} · {unit.grade_level}
                  </li>)}</ul>
                </li>)}</ol>
              </details>}
              {existing.assignment_cancellation && <p className="muted">
                Storniert: {existing.assignment_cancellation.reason}
              </p>}
              {existing.status === 'accepted' && <button type="button" className="secondary"
                disabled={busyId !== null}
                onClick={() => cancelAccepted(existing)}>
                {busyId === existing.application_id ? 'Wird storniert …' : 'Bestätigten Einsatz stornieren'}
              </button>}
              {existing.status === 'offered' && <button type="button" className="secondary" disabled={busyId !== null}
                onClick={() => cancel(existing)}>
                {busyId === existing.application_id ? 'Wird zurückgezogen …' : 'Offenes Angebot zurückziehen'}
              </button>}
            </div>}
        {application.status === 'pending' && group?.status === 'open' &&
            (!existing || existing.status === 'declined' || existing.status === 'cancelled')
            ? <>
              <p className="muted">{existing ? 'Neues Angebot nach Ablehnung oder Rücknahme: passende Lektionen erneut auswählen.' : 'Wähle die Lektionen aus, die du tatsächlich anbieten möchtest:'}</p>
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
                      : `Lektion #${id}`}</span>
                    <small>{available ? 'Ausgewählt' : 'Nicht verfügbar'}</small>
                  </label>
                })}
              </div>
              <label className="teaching-offer-note">Mitteilung an die Lehrperson (optional)
                <textarea maxLength="1000" rows="2" value={notes[application.id] || ''}
                  onChange={(e) => setNotes((old) => ({ ...old, [application.id]: e.target.value }))}/>
              </label>
              <button className="primary" disabled={busyId !== null || !chosenFor(application).length}
                onClick={() => create(application)}>
                {busyId === application.id ? 'Wird gesendet …' : existing ? 'Erneutes Teilangebot senden →' : 'Teilangebot senden →'}
              </button>
            </>
            : !existing && <p className="muted">Für diese Bewerbung kann aktuell kein Angebot erstellt werden.</p>}
      </article>
    })}
  </div>
}
