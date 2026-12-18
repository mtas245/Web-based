import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { apiRequest, login } from './api'
import { validateTimeRange } from './validation'
import TeacherDashboard from './TeacherDashboard'
import TeacherVerification from './TeacherVerification'
import AdminApplications from './AdminApplications'
import RegisterForm from './RegisterForm'
import PlatformAdminPortal from './PlatformAdminPortal'
import AdminTeachingUnits from './AdminTeachingUnits'
import AdminActionCenter from './AdminActionCenter'
import RequestFilters from './RequestFilters'
import { filterRequests } from './dashboard-utils'
import RequestRow from './RequestRow'
import './style.css'
import './responsive-admin.css'
import './admin-workflow.css'
import './school-portal.css'

function EduSubMark() {
  return <span className="brand-icon" aria-hidden="true">
    <svg viewBox="0 0 32 32" width="28" height="28" fill="none" role="presentation">
      <path d="M16 25.5c-3.6-2.8-7.1-3.4-11-3.4V7.5c4.4 0 7.9 1 11 3.8 3.1-2.8 6.6-3.8 11-3.8v14.6c-3.9 0-7.4.6-11 3.4Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/>
      <path d="M16 11.3v14.2M8.5 13h3.3M20.2 13h3.3M8.5 17h3.3M20.2 17h3.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>
    </svg>
  </span>
}

const initialForm = { date: '', grade_level: '', subject_id: '', start: '', end: '', note: '' }
const initialFilters = { query: '', status: 'all', grade: 'all' }

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('edusub_token') || '')
  const [user, setUser] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [requests, setRequests] = useState([])
  const [subjects, setSubjects] = useState([])
  const [grades, setGrades] = useState([])
  const [form, setForm] = useState(initialForm)
  const [showForm, setShowForm] = useState(false)
  const [formError, setFormError] = useState('')
  const [teacherRequests, setTeacherRequests] = useState([])
  const [teacherApplications, setTeacherApplications] = useState([])
  const [showRegistration, setShowRegistration] = useState(false)
  const [pendingApplicationsCount, setPendingApplicationsCount] = useState(null)
  const [pendingTeachersCount, setPendingTeachersCount] = useState(null)
  const [requestFilters, setRequestFilters] = useState(initialFilters)
  const [schoolView, setSchoolView] = useState('overview')
  const [schoolMetrics, setSchoolMetrics] = useState(null)
  const [schoolMetricsError, setSchoolMetricsError] = useState('')

  // Group activity is separate from legacy individual requests. Refresh on every
  // return to Overview so changes made in other tabs are reflected.
  useEffect(() => {
    if (!token || user?.role !== 'admin' || schoolView !== 'overview') return
    let active = true
    setSchoolMetrics(null)
    setSchoolMetricsError('')
    Promise.all([
      apiRequest('/assignment-groups/', { token }),
      apiRequest('/assignment-groups/applications/school', { token }),
      apiRequest('/assignment-groups/offers/school', { token }),
    ]).then(([groups, applications, offers]) => {
      if (!active) return
      const units = groups.flatMap((group) => group.units || [])
      setSchoolMetrics({
        groups: groups.length,
        openLessons: units.filter((unit) => unit.status === 'open').length,
        filledLessons: units.filter((unit) => unit.status === 'filled').length,
        pendingGroupApplications: applications.filter((item) => item.status === 'pending').length,
        pendingOffers: offers.filter((item) => item.status === 'offered').length,
        confirmedOffers: offers.filter((item) => item.status === 'accepted').length,
      })
    }).catch((err) => { if (active) setSchoolMetricsError(err.message) })
    return () => { active = false }
  }, [token, user?.role, schoolView])

  function signOut() {
    sessionStorage.removeItem('edusub_token')
    setToken('')
    setUser(null)
    setRequests([])
    setPendingApplicationsCount(null)
    setPendingTeachersCount(null)
    setError('')
    setSuccess('')
    setSchoolView('overview')
  }

  useEffect(() => {
    if (!token) return
    let cancelled = false
    async function initialize() {
      setLoading(true)
      setError('')
      try {
        const current = await apiRequest('/auth/me', { token })
        if (current.role === 'admin') {
          const [allRequests, availableSubjects, availableGrades] = await Promise.all([
            apiRequest('/requests/', { token }),
            apiRequest('/subjects/', { token }),
            apiRequest('/requests/grade-levels'),
          ])
          if (!cancelled) {
            setUser(current)
            setRequests(allRequests)
            setSubjects(availableSubjects)
            setGrades(availableGrades)
          }
          // The overview's application counter is available before the Applications tab opens.
          apiRequest('/applications/pending', { token })
            .then((pending) => { if (!cancelled) setPendingApplicationsCount(pending.length) })
            .catch(() => { if (!cancelled) setPendingApplicationsCount(null) })
        } else if (current.role === 'platform_admin') {
          if (!cancelled) setUser(current)
        } else if (current.role === 'teacher') {
          if (!current.is_approved) {
            // Pending teachers can sign in and review their account, but cannot use
            // the protected teaching-request or application endpoints.
            if (!cancelled) setUser(current)
            return
          }
          const [available, mine, availableSubjects] = await Promise.all([
            apiRequest('/requests/open', { token }),
            apiRequest('/applications/my', { token }),
            apiRequest('/subjects/', { token }),
          ])
          if (!cancelled) {
            setTeacherRequests(available)
            setTeacherApplications(mine)
            setSubjects(availableSubjects)
            setUser(current)
          }
        } else {
          throw new Error('Unsupported user role.')
        }
      } catch (err) {
        if (!cancelled) {
          if (err.message.includes('Your session is invalid')) signOut()
          setError(err.message)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    initialize()
    return () => { cancelled = true }
  }, [token])

  async function handleLogin(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await login(email.trim(), password)
      if (!['admin', 'teacher', 'platform_admin'].includes(result.role)) throw new Error('This user role is not supported.')
      sessionStorage.setItem('edusub_token', result.access_token)
      setToken(result.access_token)
      setPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function refreshRequests() {
    const updated = await apiRequest('/requests/', { token })
    setRequests(updated)
  }

  async function handleCreate(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    const timeError = validateTimeRange(form.start, form.end)
    if (timeError) {
      setFormError(timeError)
      return
    }
    setFormError('')
    setBusy(true)
    try {
      const payload = {
        date: form.date,
        grade_level: form.grade_level,
        subject_id: Number(form.subject_id),
        time_slot: form.start && form.end ? `${form.start}-${form.end}` : null,
        note: form.note.trim() || null,
      }
      await apiRequest('/requests/', { token, method: 'POST', body: JSON.stringify(payload) })
      await refreshRequests()
      setSuccess('Substitute request created successfully.')
      setForm(initialForm)
      setShowForm(false)
    } catch (err) {
      setError(err.message)
      setFormError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const subjectName = (id) => subjects.find((subject) => subject.id === id)?.name || `Subject #${id}`
  const visibleRequests = filterRequests(requests, requestFilters, subjectName)
  const openCount = requests.filter((request) => request.status === 'open').length
  const filledCount = requests.filter((request) => request.status === 'filled').length
  const today = new Date().toLocaleDateString('en-CA')

  if (!token) {
    return <main className="login-layout">
      <section className="intro-panel">
        <div className="brand brand-light"><EduSubMark /> EduSub</div>
        <div className="intro-copy"><span className="eyebrow">MAKING SCHOOL STAFFING EASIER.</span><h1>The right substitute. At the right time.</h1><p>Manage substitute teaching requests, applications and placements in one clear, streamlined platform.</p></div>
      </section>
      <section className="login-panel">
        {showRegistration ? <div className="login-card"><RegisterForm onBack={() => { setShowRegistration(false); setError('') }} /></div> :
        <div className="login-card"><span className="pill">School staff & substitute teachers</span><h2>Welcome back</h2><p className="muted">Sign in to manage substitute placements or apply for teaching opportunities.</p>
          <form onSubmit={handleLogin} className="stack">
            <label>Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@school.example" required /></label>
            <label>Password
              <span className="password-field">
                <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
                <button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((previous) => !previous)}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
            {error && <p className="alert error" role="alert">{error}</p>}
            <button className="primary full" disabled={busy || loading}>{busy || loading ? 'Signing in …' : 'Sign in →'}</button>
          </form>
          <p className="login-hint">Local demo: Use your school administrator or approved substitute teacher account. Never use real personal information in the demo.</p>
          <button type="button" className="secondary full" onClick={() => { setShowRegistration(true); setError('') }}>Register as a substitute teacher</button>
        </div>
        }
      </section>
    </main>
  }

  // The token arrives before /auth/me and the initial API requests finish.
  // Never render the dashboard while user is null: it needs user.full_name.
  if (!user) {
    return <main className="loading-screen">
      <div className="loading-card" role="status">
        <div className="brand"><EduSubMark /> EduSub</div>
        <h2>{error ? 'Could not load dashboard' : 'Loading dashboard …'}</h2>
        <p className="muted">{error || 'Loading your profile and substitute requests.'}</p>
        {error && <button className="secondary" onClick={signOut}>Back to sign in</button>}
      </div>
    </main>
  }

  if (user.role === 'teacher') {
    if (!user.is_approved) {
      return <TeacherVerification token={token} user={user} onLogout={signOut} />
    }
    return <TeacherDashboard token={token} user={user} subjects={subjects} initialRequests={teacherRequests} initialApplications={teacherApplications} onLogout={signOut} />
  }

  if (user.role === 'platform_admin') {
    return <PlatformAdminPortal token={token} user={user} onLogout={signOut} onPendingCountChange={setPendingTeachersCount} />
  }

    const schoolNav = [
    { id: 'overview', title: 'Overview', icon: '▦' },
    { id: 'groups', title: 'Teaching Groups', icon: '▤' },
    { id: 'applications', title: 'Applications', icon: '♙' },
    { id: 'offers', title: 'Offers', icon: '✉' },
    { id: 'requests', title: 'Substitute Requests', icon: '▣' },
  ]
  const navTo = (view) => { setSchoolView(view); setError(''); setSuccess(''); window.scrollTo?.({ top: 0, behavior: 'auto' }) }
  const firstName = user.full_name?.trim().split(/\s+/)[0] || 'Admin'
  const schoolTitle = user.school_name || 'Your school'
  const schoolTitleForView = schoolView === 'overview'
    ? `Welcome back, ${firstName}!`
    : schoolNav.find((item) => item.id === schoolView)?.title
  const descriptions = {
    overview: 'Manage your school’s substitute teaching needs at a glance.',
    groups: 'Create and manage teaching groups and lesson availability.',
    applications: 'Review applications for teaching groups and individual requests.',
    offers: 'Manage partial offers, revisions, confirmations and cancellations.',
    requests: 'Create, edit and monitor individual substitute requests.',
  }

  return <div className="app-shell school-admin-shell">
    <aside className="sidebar school-admin-sidebar">
      <div className="brand"><EduSubMark /> EduSub</div>
      <span className="nav-label">SCHOOL ADMINISTRATION</span>
      <nav className="school-admin-nav" aria-label="School administration navigation">
        {schoolNav.map((item) => <button key={item.id} type="button"
          className={'school-nav-button' + (schoolView === item.id ? ' active' : '')}
          aria-current={schoolView === item.id ? 'page' : undefined}
          onClick={() => navTo(item.id)}>
          <span className="school-nav-icon" aria-hidden="true">{item.icon}</span>{item.title}
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="avatar">{user.full_name?.[0]?.toUpperCase() || 'A'}</div>
        <div><strong title={user.full_name}>{user.full_name}</strong><small title={schoolTitle}>{schoolTitle}</small></div>
      </div>
    </aside>
    <div className="main-column">
      <header className="topbar school-admin-topbar">
        <div className="mobile-brand">EduSub</div>
        <span className="topbar-caption">School Administration</span>
        <div className="school-admin-account">
          <span className="school-admin-account-avatar" aria-hidden="true">{user.full_name?.[0]?.toUpperCase() || 'A'}</span>
          <span className="school-admin-account-info"><strong title={user.full_name}>{user.full_name}</strong><small title={schoolTitle}>{schoolTitle}</small></span>
          <button type="button" className="school-sign-out" onClick={signOut}>Sign out <span aria-hidden="true">↗</span></button>
        </div>
      </header>
      <main className="content school-admin-content">
        <div className="page-heading school-admin-heading">
          <div><span className="eyebrow dark">SCHOOL ADMIN · {schoolTitle}</span>
            <h1>{schoolTitleForView}</h1>
            <p className="muted">{descriptions[schoolView]}</p>
          </div>
          {schoolView === 'requests' && <button type="button" className="primary" onClick={() => { setShowForm((previous) => !previous); setError(''); setSuccess(''); setFormError('') }}>{showForm ? 'Close request form' : '＋ New request'}</button>}
        </div>
        <nav className="school-admin-mobile-nav" aria-label="School administration sections">
          {schoolNav.map((item) => <button key={item.id} type="button" onClick={() => navTo(item.id)}
            className={'school-nav-button' + (schoolView === item.id ? ' active' : '')}
            aria-current={schoolView === item.id ? 'page' : undefined}>{item.title}</button>)}
        </nav>
        {error && <p className="alert error" role="alert">{error}</p>}
        {success && <p className="alert success" role="status">{success}</p>}
        {schoolView === 'overview' && <>
          <section className="stats" aria-label="Teaching group overview">
            <button type="button" className="stat dashboard-stat-link" onClick={() => navTo('groups')} aria-label="View teaching groups"><span>Teaching groups</span><strong>{schoolMetrics?.groups ?? '—'}</strong><small>Groups created by your school</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navTo('groups')} aria-label="View open lessons"><span>Open lessons</span><strong>{schoolMetrics?.openLessons ?? '—'}</strong><small>Lessons awaiting coverage</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navTo('groups')} aria-label="View filled lessons"><span>Filled lessons</span><strong>{schoolMetrics?.filledLessons ?? '—'}</strong><small>Currently confirmed placements</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navTo('applications')} aria-label="View group applications"><span>Group applications</span><strong>{schoolMetrics?.pendingGroupApplications ?? '—'}</strong><small>Pending group applications</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navTo('offers')} aria-label="View offers awaiting reply"><span>Offers awaiting reply</span><strong>{schoolMetrics?.pendingOffers ?? '—'}</strong><small>Sent to teachers</small></button>
            <button type="button" className="stat dashboard-stat-link" onClick={() => navTo('offers')} aria-label="View confirmed offers"><span>Confirmed offers</span><strong>{schoolMetrics?.confirmedOffers ?? '—'}</strong><small>Active accepted offers</small></button>
          </section>
          {schoolMetricsError && <p className="alert error" role="alert">Teaching-group statistics could not be loaded: {schoolMetricsError}</p>}
          <p className="muted">Individual substitute requests: {requests.length} total · {openCount} open · {filledCount} filled. These are tracked separately from teaching groups.</p>
          <AdminActionCenter requests={requests} pendingApplications={pendingApplicationsCount} subjectName={subjectName} onNavigate={navTo} />
          <section className="school-quick-actions">
            <h2>Manage your school</h2>
            <div className="school-quick-grid">
              <button type="button" onClick={() => navTo('groups')}><strong>Teaching Groups</strong><span>Create or review multi-lesson groups →</span></button>
              <button type="button" onClick={() => navTo('applications')}><strong>Applications</strong><span>Review teacher applications →</span></button>
              <button type="button" onClick={() => navTo('offers')}><strong>Offers</strong><span>Review offers and confirmed assignments →</span></button>
              <button type="button" onClick={() => navTo('requests')}><strong>Substitute Requests</strong><span>Manage individual requests →</span></button>
            </div>
          </section>
        </>}
        {schoolView === 'groups' && <AdminTeachingUnits token={token} grades={grades} subjects={subjects} mode="groups" />}
        {schoolView === 'applications' && <>
          <AdminTeachingUnits token={token} grades={grades} subjects={subjects} mode="applications" />
          <AdminApplications token={token} requests={requests} onRequestsChanged={refreshRequests} onPendingCountChange={setPendingApplicationsCount} />
        </>}
        {schoolView === 'offers' && <AdminTeachingUnits token={token} grades={grades} subjects={subjects} mode="offers" />}
        {schoolView === 'requests' && <>
      {showForm && <section className="form-card"><div className="card-heading"><div><h2>New substitute request</h2><p className="muted">Create a single-lesson request for your school.</p></div><button className="icon-button" aria-label="Close form" onClick={() => setShowForm(false)}>✕</button></div><form onSubmit={handleCreate} className="request-form"><label>Date<input type="date" min={today} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label><label>Class<select value={form.grade_level} onChange={(event) => setForm({ ...form, grade_level: event.target.value })} required><option value="">Please select</option>{grades.map((grade) => <option key={grade} value={grade}>{grade}</option>)}</select></label><label>Subject<select value={form.subject_id} onChange={(event) => setForm({ ...form, subject_id: event.target.value })} required><option value="">Please select</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><div className="time-row"><label>From<input type="time" value={form.start} onChange={(event) => { setForm({ ...form, start: event.target.value }); setFormError('') }} /></label><label>To<input type="time" value={form.end} onChange={(event) => { setForm({ ...form, end: event.target.value }); setFormError('') }} /></label></div><label className="wide">Note (optional)<textarea rows="3" maxLength="1000" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Important information about the lesson …" /></label>{formError && <p className="alert error form-error" role="alert">{formError}</p>}<div className="form-actions"><button type="button" className="secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="primary" disabled={busy || !subjects.length}>{busy ? 'Saving …' : 'Create request →'}</button></div></form>{!subjects.length && <p className="hint">No subjects are available. An administrator must first seed the catalogue using <code>POST /api/v1/subjects/seed</code>.</p>}</section>}
      <section id="requests-list" className="table-card responsive-request-card"><div className="card-heading"><div><h2>Substitute requests</h2><p className="muted">View, filter and manage individual substitute requests.</p></div><button className="secondary" onClick={async () => { setError(''); try { await refreshRequests() } catch (err) { setError(err.message) } }}>↻ Refresh</button></div><RequestFilters value={requestFilters} onChange={setRequestFilters} grades={grades} count={visibleRequests.length} total={requests.length} /><div className="table-scroll" tabIndex={0} role="region" aria-label="Substitute requests table"><table><thead><tr><th>DATE</th><th>CLASS</th><th>SUBJECT</th><th>TIME</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{visibleRequests.map((request) => <RequestRow key={request.id} request={request} token={token} grades={grades} subjects={subjects} subjectName={subjectName} onChanged={refreshRequests} />)}</tbody></table></div>{!requests.length ? <div className="empty">No substitute requests yet. Create your first request.</div> : !visibleRequests.length && <div className="empty">No requests match your filters.</div>}</section>
        </>}
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')).render(<App />)
