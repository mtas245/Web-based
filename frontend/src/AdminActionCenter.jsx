import React from 'react'
import { upcomingOpenRequests } from './dashboard-utils'

export default function AdminActionCenter({ requests, pendingApplications, subjectName, onNavigate = () => {} }) {
  const upcoming = upcomingOpenRequests(requests)
  const next = upcoming[0]
  const pendingTotal = (pendingApplications ?? 0) + upcoming.length

  return <section className="action-center" aria-labelledby="action-center-title">
    <div className="action-center-heading">
      <div><span className="eyebrow dark">AT A GLANCE</span><h2 id="action-center-title">What needs your attention</h2><p className="muted">Upcoming individual requests and pending application decisions.</p></div>
      <span className="action-counter">{pendingTotal} {pendingTotal === 1 ? 'item' : 'items'}</span>
    </div>
    <div className="action-grid">
      <a className="action-item" href="#requests-list" onClick={(event) => { event.preventDefault(); onNavigate("requests") }}>
        <span className="action-icon" aria-hidden="true">◷</span>
        <div><strong>{upcoming.length} {upcoming.length === 1 ? 'open request' : 'open requests'} in the next 7 days</strong>
          <p>{next ? `${next.grade_level} · ${subjectName(next.subject_id)} · ${new Date(`${next.date}T12:00:00`).toLocaleDateString('en-GB')}` : 'No upcoming individual requests.'}</p></div>
        <span className="action-arrow" aria-hidden="true">→</span>
      </a>
      <a className="action-item" href="#pending-applications" onClick={(event) => { event.preventDefault(); onNavigate("applications") }}>
        <span className="action-icon" aria-hidden="true">✉</span>
        <div><strong>{pendingApplications === null ? 'Loading applications' : `${pendingApplications} ${pendingApplications === 1 ? 'application awaiting' : 'applications awaiting'} a decision`}</strong><p>Review applicants and make a decision.</p></div>
        <span className="action-arrow" aria-hidden="true">→</span>
      </a>
    </div>
  </section>
}
