import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'

/** Admin decisions are made by the API. This component only presents the workflow. */
export default function AdminApplications({ token, requests, onRequestsChanged, onPendingCountChange }) {
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function reload() {
    const pending = await apiRequest('/applications/pending', { token })
    setApplications(pending)
    onPendingCountChange(pending.length)
  }

  useEffect(() => {
    let cancelled = false
    apiRequest('/applications/pending', { token }).then((pending) => {
      if (!cancelled) {
        setApplications(pending)
        onPendingCountChange(pending.length)
      }
    }).catch((err) => {
      if (!cancelled) setError(err.message)
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [token, onPendingCountChange])

  // School admins may manage pending applications, but cannot list all teacher profiles.
  const teacherName = (id) => `Teacher #${id}`
  const requestLabel = (id) => {
    const request = requests.find((item) => item.id === id)
    return request ? `${request.grade_level} · ${request.date}` : `Request #${id}`
  }

  async function decide(application, action) {
    const verb = action === 'approve' ? 'approve' : 'decline'
    if (!window.confirm(`Are you sure you want to ${verb} the application from ${teacherName(application.teacher_id)}?`)) return
    setBusyId(application.id)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/applications/${application.id}/${action}`, { token, method: 'PATCH' })
      // Refresh both lists: approval also changes the request status to filled.
      await Promise.all([reload(), onRequestsChanged()])
      setNotice(action === 'approve'
        ? 'Application approved. The request has been refreshed and should now be filled.'
        : 'Application declined. Pending applications have been refreshed.')
    } catch (err) {
      setError(err.message)
      // The backend may have changed even if refreshing failed; offer another reload.
    } finally {
      setBusyId(null)
    }
  }

  async function refresh() {
    setLoading(true)
    setError('')
    try {
      await Promise.all([reload(), onRequestsChanged()])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return <section id="pending-applications" className="table-card" aria-label="Application management">
    <div className="card-heading"><div><h2>Individual-request applications <span className="teacher-count">{applications.length}</span></h2><p className="muted">Pending applications for individual substitute requests. Review and approve or decline them separately from teaching groups.</p></div><button className="secondary" disabled={loading || busyId !== null} onClick={refresh}><span className="refresh-symbol" aria-hidden="true">↻</span> Refresh applications</button></div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p className="alert success" role="status">{notice}</p>}
    {loading ? <p className="muted">Loading applications …</p> : <>
      {!!applications.length && <div className="table-scroll"><table><thead><tr><th>TEACHER</th><th>REQUEST</th><th>APPLIED ON</th><th>ACTIONS</th></tr></thead><tbody>{applications.map((application) => <tr key={application.id}><td>{teacherName(application.teacher_id)}</td><td>{requestLabel(application.request_id)}</td><td>{new Date(application.applied_at).toLocaleDateString('en-GB')}</td><td><div className="decision-actions"><button className="primary" disabled={busyId !== null} onClick={() => decide(application, 'approve')}>{busyId === application.id ? 'Please wait …' : 'Approve'}</button><button className="secondary" disabled={busyId !== null} onClick={() => decide(application, 'reject')}>Decline</button></div></td></tr>)}</tbody></table></div>}
      {!applications.length && <div className="school-applications-empty"><strong>No applications awaiting review</strong><p>New individual-request applications will appear here when a substitute teacher applies.</p></div>}
    </>}
  </section>
}
