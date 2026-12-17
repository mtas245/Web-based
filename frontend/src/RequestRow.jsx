import React, { useState } from 'react'
import { apiRequest } from './api'
import { validateTimeRange } from './validation'
import './request-row.css'

function initialValues(request) {
  const [start = '', end = ''] = request.time_slot?.split('-') || []
  return {
    date: request.date,
    grade_level: request.grade_level,
    subject_id: String(request.subject_id),
    start,
    end,
    note: request.note || '',
  }
}

export default function RequestRow({ request, token, grades, subjects, subjectName, onChanged }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(() => initialValues(request))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const change = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
    setError('')
  }

  async function save(event) {
    event.preventDefault()
    const timeError = validateTimeRange(form.start, form.end)
    if (timeError) { setError(timeError); return }

    setBusy(true)
    setError('')
    try {
      await apiRequest(`/requests/${request.id}`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({
          date: form.date,
          grade_level: form.grade_level,
          subject_id: Number(form.subject_id),
          time_slot: form.start ? `${form.start}-${form.end}` : null,
          note: form.note.trim() || null,
        }),
      })
      await onChanged()
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm(`Request #${request.id}? Delete this request? This action cannot be undone.`)) return
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/requests/${request.id}`, { token, method: 'DELETE' })
      await onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const statusLabel = { open: '● Open', filled: '● Filled', closed: '● Closed' }
  return <>
    <tr>
      <td data-label="Date">{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${request.date}T12:00:00`))}</td>
      <td data-label="Class"><span className="grade">{request.grade_level}</span></td>
      <td data-label="Subject">{subjectName(request.subject_id)}</td>
      <td data-label="Time">{request.time_slot || '—'}</td>
      <td data-label="Status"><span className={`status ${request.status}`}>{statusLabel[request.status] || request.status}</span></td>
      <td data-label="Actions">
        {request.status === 'open' ? <div className="row-actions">
          <button type="button" className="secondary small" disabled={busy} onClick={() => { setForm(initialValues(request)); setError(''); setEditing(!editing) }}>{editing ? 'Close' : 'Edit'}</button>
          <button type="button" className="danger small" disabled={busy} onClick={remove}>Delete</button>
        </div> : <span className="muted">Not editable</span>}
        {!editing && error && <p className="row-error" role="alert">{error}</p>}
      </td>
    </tr>
    {editing && <tr className="edit-row"><td colSpan={6}>
      <form onSubmit={save} className="request-form edit-form">
        <label>Date<input type="date" min={new Date().toLocaleDateString('en-CA')} value={form.date} onChange={(event) => change('date', event.target.value)} required /></label>
        <label>Classnstufe<select value={form.grade_level} onChange={(event) => change('grade_level', event.target.value)} required>{grades.map((grade) => <option key={grade} value={grade}>{grade}</option>)}</select></label>
        <label>Subject<select value={form.subject_id} onChange={(event) => change('subject_id', event.target.value)} required>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
        <div className="time-row"><label>From<input type="time" value={form.start} onChange={(event) => change('start', event.target.value)} /></label><label>To<input type="time" value={form.end} onChange={(event) => change('end', event.target.value)} /></label></div>
        <label className="wide">Note (optional)<textarea rows="2" maxLength="1000" value={form.note} onChange={(event) => change('note', event.target.value)} /></label>
        {error && <p className="alert error form-error" role="alert">{error}</p>}
        <div className="form-actions"><button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(false); setError('') }}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving …' : 'Save changes'}</button></div>
      </form>
    </td></tr>}
  </>
}
