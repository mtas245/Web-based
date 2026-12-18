import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import EduSubBrand from './EduSubBrand'
import TeacherTeachingGroups from './TeacherTeachingGroups'
import TeacherGroupOffers from './TeacherGroupOffers'
import './teacher-portal.css'

function formatDate(value) {
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'offers', label: 'My offers' },
  { id: 'applications', label: 'My applications' },
]

/** Role-focused teacher portal; only the API decides whether an application is allowed. */
export default function TeacherDashboard({ token, user, subjects, initialRequests, initialApplications, onLogout }) {
  const [view, setView] = useState('overview')
  const [viewFocus, setViewFocus] = useState('all')
  const [requests, setRequests] = useState(initialRequests)
  const [applications, setApplications] = useState(initialApplications)
  const [grade, setGrade] = useState('all')
  const [school, setSchool] = useState('all')
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [groupsRefreshKey, setGroupsRefreshKey] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [groupMetrics, setGroupMetrics] = useState(null)
  const [groupMetricsError, setGroupMetricsError] = useState('')

  // Refresh group statistics each time Overview opens. Child views own their
  // own application/offer mutations; they do not modify these counters directly.
  useEffect(() => {
    if (view !== 'overview') return
    let active = true
    setGroupMetrics(null)
    setGroupMetricsError('')
    Promise.all([
      apiRequest('/assignment-groups/open', { token }),
      apiRequest('/assignment-groups/applications/my', { token }),
      apiRequest('/assignment-groups/offers/my', { token }),
    ]).then(([groups, groupApplications, offers]) => {
      if (!active) return
      setGroupMetrics({
        openLessons: groups.flatMap((group) => group.units || []).filter((unit) => unit.status === 'open').length,
        groupApplications: groupApplications.length,
        pendingOffers: offers.filter((offer) => offer.status === 'offered').length,
        confirmedLessons: offers.filter((offer) => offer.status === 'accepted')
          .reduce((sum, offer) => sum + offer.unit_ids.length, 0),
      })
    }).catch((err) => { if (active) setGroupMetricsError(err.message) })
    return () => { active = false }
  }, [token, view])

  const appliedIds = new Set(applications.map((item) => item.request_id))
  const visibleRequests = requests.filter((item) =>
    (grade === 'all' || item.grade_level === grade) &&
    (school === 'all' || String(item.school_id) === school))
  const pageSize = 5
  const totalPages = Math.max(1, Math.ceil(visibleRequests.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pagedRequests = visibleRequests.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const gradeOptions = [...new Set(requests.map((item) => item.grade_level))].sort()
  const schoolOptions = [...new Map(requests.map((item) => [item.school_id, item.school_name || `School #${item.school_id}`])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
  const subjectName = (id) => subjects.find((item) => item.id === id)?.name ?? `Subject #${id}`
  const firstName = user.full_name?.trim().split(/\s+/)[0] || 'there'

  async function reloadRequests() {
    const [available, mine] = await Promise.all([
      apiRequest('/requests/open', { token }),
      apiRequest('/applications/my', { token }),
    ])
    setRequests(available)
    setApplications(mine)
  }

  async function refresh() {
    setRefreshing(true)
    setError('')
    try {
      await reloadRequests()
      setGroupsRefreshKey((key) => key + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setRefreshing(false)
    }
  }

  async function apply(requestId) {
    setBusyId(requestId)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/requests/${requestId}/apply`, { token, method: 'POST' })
      await reloadRequests()
      setNotice('Application submitted. You can track it under My applications.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const navigate = (next, focus = 'all') => {
    setViewFocus(focus)
    setView(next)
    setError('')
    setNotice('')
    window.scrollTo?.({ top: 0, behavior: 'auto' })
  }

  return <div className="teacher-layout">
    <header className="teacher-topbar teacher-portal-topbar">
      <div className="brand"><EduSubBrand /> EduSub</div>
      <div className="teacher-actions teacher-account-actions">
        <div className="teacher-account" title={user.full_name}>
          <span className="teacher-account-avatar" aria-hidden="true">{user.full_name?.trim()[0]?.toUpperCase() || 'T'}</span>
          <span className="teacher-account-details"><strong>{user.full_name}</strong><small>Substitute teacher</small></span>
        </div>
        <button type="button" className="teacher-sign-out" onClick={onLogout} aria-label="Sign out of EduSub">Sign out <span aria-hidden="true">↗</span></button>
      </div>
    </header>

    <div className="teacher-portal-shell">
      <nav className="teacher-portal-nav" aria-label="Teacher portal navigation">
        <span className="teacher-nav-eyebrow">TEACHER PORTAL</span>
        {NAV_ITEMS.map((item) => <button type="button" key={item.id}
          className={'teacher-nav-link' + (view === item.id ? ' active' : '')}
          aria-current={view === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>
          {item.label}
        </button>)}
      </nav>

      <main className="teacher-content teacher-portal-main">
        <div className="page-heading teacher-page-heading">
          <div><span className="eyebrow dark">TEACHER PORTAL</span>
            <h1>{view === 'overview' ? `Welcome back, ${firstName}!` : NAV_ITEMS.find((item) => item.id === view)?.label}</h1>
            <p className="muted">{{
              overview: 'Your teaching opportunities, applications and offers at a glance.',
              opportunities: 'Browse teaching groups and open substitute requests across participating schools.',
              offers: 'Review, accept or decline offers from schools.',
              applications: 'Track your submitted applications and their current status.',
            }[view]}</p>
          </div>
          {(view === 'opportunities' || view === 'applications') &&
            <button type="button" className="secondary" disabled={refreshing || busyId !== null} onClick={refresh}>
              <span className="refresh-symbol" aria-hidden="true">↻</span> {refreshing ? 'Refreshing …' : 'Refresh all'}
            </button>}
        </div>

        {error && <p className="alert error" role="alert">{error}</p>}
        {notice && <p className="alert success" role="status">{notice}</p>}

        {view === 'overview' && <>
          <div className="teacher-overview-stats" aria-label="Teaching activity overview">
            <button type="button" className="stat dashboard-stat-link" onClick={() => navigate('opportunities', 'groups')} aria-label="View open group lessons"><span>Open group lessons</span><strong>{groupMetrics?.openLessons ?? '—'}</strong><small>Available in teaching groups</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navigate('applications', 'groups')} aria-label="View my group applications"><span>My group applications</span><strong>{groupMetrics?.groupApplications ?? '—'}</strong><small>Teaching-group submissions</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navigate('offers', 'offered')} aria-label="View offers awaiting my reply"><span>Offers awaiting my reply</span><strong>{groupMetrics?.pendingOffers ?? '—'}</strong><small>Offers to accept or decline</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navigate('offers', 'accepted')} aria-label="View my confirmed lessons"><span>My confirmed lessons</span><strong>{groupMetrics?.confirmedLessons ?? '—'}</strong><small>Active confirmed group lessons</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navigate('opportunities', 'individual')} aria-label="View open individual requests"><span>Open individual requests</span><strong>{requests.length}</strong><small>Single-lesson opportunities</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navigate('applications', 'individual')} aria-label="View my individual applications"><span>My individual applications</span><strong>{applications.length}</strong><small>{applications.filter((item) => item.status === 'pending').length} pending</small></button>
          </div>
          {groupMetricsError && <p className="alert error" role="alert">Teaching-group statistics could not be loaded: {groupMetricsError}</p>}
          <div className="teacher-overview-links">
            <section className="table-card teacher-overview-card"><h2>Find teaching opportunities</h2><p className="muted">Browse teaching groups, select eligible lessons and apply to schools.</p><button type="button" className="primary" onClick={() => navigate('opportunities')}>Browse opportunities →</button></section>
            <section className="table-card teacher-overview-card"><h2>My teaching offers</h2><p className="muted">Review new offers and track confirmed or cancelled assignments.</p><button type="button" className="secondary" onClick={() => navigate('offers')}>View my offers →</button></section>
            <section className="table-card teacher-overview-card"><h2>My applications</h2><p className="muted">See your teaching-group applications and individual request applications.</p><button type="button" className="secondary" onClick={() => navigate('applications')}>View applications →</button></section>
          </div>
          <p className="muted teacher-overview-disclaimer">Teaching-group and individual-request metrics are shown separately. Cancelled assignments do not count as confirmed lessons.</p>
        </>}

        {view === 'opportunities' && <>
          {viewFocus !== 'all' && <div className="teacher-smart-focus"><span>Showing {viewFocus === 'groups' ? 'open teaching-group lessons' : 'individual requests'}</span><button type="button" onClick={() => setViewFocus('all')}>Show all opportunities</button></div>}
          {viewFocus !== 'individual' && <TeacherTeachingGroups token={token} subjects={subjects} applicationsOnly={false} refreshKey={groupsRefreshKey} />}
          {viewFocus !== 'groups' && <section className="table-card">
            <div className="card-heading"><div>
              <h2>Open individual requests <span className="teacher-count">{visibleRequests.length}</span></h2>
              <p className="muted">Single-lesson requests from participating schools.</p>
            </div><div className="teacher-filter-controls">
              <label className="teacher-filter">School<select aria-label="Filter by school" value={school} onChange={(e) => { setSchool(e.target.value); setPage(1) }}><option value="all">All schools</option>{schoolOptions.map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}</select></label>
              <label className="teacher-filter">Class<select aria-label="Filter by class" value={grade} onChange={(e) => { setGrade(e.target.value); setPage(1) }}><option value="all">All classes</option>{gradeOptions.map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
            </div></div>
            <div className="teacher-list">{pagedRequests.map((request) => <article className="teacher-request" key={request.id}>
              <div className="teacher-request-info">
                <div className="teacher-school-name">{request.school_name || `School #${request.school_id}`}</div>
                <div className="teacher-request-date">{formatDate(request.date)} <span className="grade">{request.grade_level}</span></div>
                <h3>{subjectName(request.subject_id)}</h3>
                <p className="muted">{request.time_slot || 'Time to be arranged'}{request.note ? ` · ${request.note}` : ''}</p>
              </div>
              <button type="button" className={appliedIds.has(request.id) ? 'secondary' : 'primary'}
                disabled={appliedIds.has(request.id) || busyId !== null} onClick={() => apply(request.id)}>
                {appliedIds.has(request.id) ? '✓ Applied' : busyId === request.id ? 'Submitting …' : 'Apply →'}
              </button>
            </article>)}</div>
            {visibleRequests.length > pageSize && <nav className="teacher-pagination" aria-label="Request pages">
              <button type="button" className="secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>← Previous</button>
              <span>Page {currentPage} of {totalPages}</span>
              <button type="button" className="secondary" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Next →</button>
            </nav>}
            {!visibleRequests.length && <div className="empty">There are no open individual requests matching your filters.</div>}
          </section>}
        </>}

        {view === 'offers' && <TeacherGroupOffers token={token} subjects={subjects} initialFilter={viewFocus} />}

        {view === 'applications' && <>
          {viewFocus !== 'all' && <div className="teacher-smart-focus"><span>Showing {viewFocus === 'groups' ? 'teaching-group applications' : 'individual-request applications'}</span><button type="button" onClick={() => setViewFocus('all')}>Show all applications</button></div>}
          {viewFocus !== 'individual' && <TeacherTeachingGroups token={token} subjects={subjects} applicationsOnly />}
          {viewFocus !== 'groups' && <section className="table-card teacher-individual-applications">
            <div className="card-heading"><div>
              <h2>Individual-request applications <span className="teacher-count">{applications.length}</span></h2>
              <p className="muted">Track applications for single-lesson substitute requests.</p>
            </div></div>
            {!applications.length
              ? <div className="teacher-applications-empty"><strong>No individual-request applications yet</strong>
                  <p>When you apply for an individual substitute request, its status will appear here.</p></div>
              : <div className="teacher-individual-application-list">{applications.map((item) => {
                const request = requests.find((entry) => entry.id === item.request_id)
                const status = item.status === 'pending' ? 'Pending review' : item.status === 'approved' ? 'Approved' : item.status === 'rejected' ? 'Declined' : item.status
                return <article className="teacher-individual-application-card" key={item.id}>
                  <div className="teacher-individual-application-top">
                    <div><span className="teacher-application-eyebrow">INDIVIDUAL SUBSTITUTE REQUEST</span>
                      <h3>{request ? subjectName(request.subject_id) : `Request #${item.request_id}`}</h3>
                      <p>{request?.school_name || 'School'}{request ? ` · ${request.grade_level} · ${formatDate(request.date)}` : ''}</p>
                    </div>
                    <span className={'teacher-application-badge ' + (item.status === 'approved' ? 'confirmed' : '')}>{status}</span>
                  </div>
                  <p className="teacher-application-guidance">Applied on {new Date(item.applied_at).toLocaleDateString('en-GB')}</p>
                </article>
              })}</div>}
          </section>}
        </>}
      </main>
    </div>
  </div>
}
