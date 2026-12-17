import React, { useEffect, useState } from 'react'
import { apiRequest } from './api'
import EduSubBrand from './EduSubBrand'
import AdminTeacherApprovals from './AdminTeacherApprovals'
import './platform-portal.css'

const tabs = [{id:'overview',label:'Overview',symbol:'▦'},{id:'reviews',label:'Qualification Reviews',symbol:'◈'}]

export default function PlatformAdminPortal({token,user,onLogout,onPendingCountChange}) {
  const [tab,setTab] = useState('overview')
  const [pending,setPending] = useState(null)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const firstName = user.full_name?.trim().split(/\s+/)[0] || 'Admin'

  async function refreshCount() {
    setBusy(true)
    setError('')
    try {
      const rows = await apiRequest('/verification/pending', {token})
      setPending(rows.length)
      onPendingCountChange?.(rows.length)
    } catch(err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    let active = true
    apiRequest('/verification/pending', {token})
      .then((rows) => { if(active) {setPending(rows.length);onPendingCountChange?.(rows.length)} })
      .catch((err) => { if(active) setError(err.message) })
    return () => {active=false}
  },[token,onPendingCountChange])

  function go(next) {
    setTab(next)
    setError('')
    window.scrollTo?.({top:0,behavior:'auto'})
  }

  return <div className="app-shell platform-admin-shell">
    <aside className="sidebar platform-admin-sidebar">
      <div className="brand"><EduSubBrand /> EduSub</div>
      <span className="nav-label">PLATFORM ADMINISTRATION</span>
      <nav aria-label="Platform administration navigation" className="platform-admin-nav">
        {tabs.map(item => <button key={item.id} type="button" className={'platform-nav-button'+(tab===item.id?' active':'')}
          aria-current={tab===item.id?'page':undefined} onClick={() => go(item.id)}>
          <span aria-hidden="true">{item.symbol}</span>{item.label}
        </button>)}
      </nav>
    </aside>
    <div className="main-column">
      <header className="topbar platform-admin-topbar">
        <span className="topbar-caption">Platform Administration</span>
        <div className="platform-account">
          <span className="platform-account-avatar" aria-hidden="true">{user.full_name?.trim()[0]?.toUpperCase() || 'A'}</span>
          <span className="platform-account-info"><strong title={user.full_name}>{user.full_name}</strong><small>Platform Administrator</small></span>
          <button className="school-sign-out" type="button" onClick={onLogout}>Sign out <span aria-hidden="true">↗</span></button>
        </div>
      </header>
      <main className="content platform-admin-content">
        <div className="page-heading">
          <div><span className="eyebrow dark">PLATFORM ADMINISTRATION</span>
            <h1>{tab==='overview'? `Welcome back, ${firstName}!` :'Qualification Reviews'}</h1>
            <p className="muted">{tab==='overview'
              ? 'Manage substitute teacher verification requests securely.'
              : 'Review education, private documents and verified teaching permissions.'}</p>
          </div>
        </div>
        <nav className="platform-mobile-nav" aria-label="Platform administration sections">
          {tabs.map(item => <button key={item.id} type="button" className={'platform-nav-button'+(tab===item.id?' active':'')} onClick={() => go(item.id)}>{item.label}</button>)}
        </nav>
        {error && <p className="alert error" role="alert">{error}</p>}
        {tab==='overview' ? <>
          <section className="platform-overview-stat">
            <div className="stat">
              <span>Pending Reviews</span><strong>{pending ?? '—'}</strong><small>Awaiting a platform administrator's decision</small>
            </div>
            <button type="button" className="secondary" disabled={busy} onClick={refreshCount}>{busy?'Refreshing …':'↻ Refresh'}</button>
          </section>
          <section className="table-card platform-overview-card">
            <span className="eyebrow dark">SECURE VERIFICATION</span>
            <h2>Review teacher qualifications</h2>
            <p className="muted">Check education details and supporting documents before approving subject-specific teaching permissions. Only platform administrators can make verification decisions.</p>
            <button type="button" className="primary" onClick={() => go('reviews')}>Open qualification reviews →</button>
          </section>
        </> : <AdminTeacherApprovals token={token} onPendingCountChange={(count)=>{setPending(count);onPendingCountChange?.(count)}} />}
      </main>
    </div>
  </div>
}
