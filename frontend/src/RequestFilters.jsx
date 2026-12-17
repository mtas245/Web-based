import React from 'react'

export default function RequestFilters({ value, onChange, grades, count, total }) {
  const update = (key, next) => onChange({ ...value, [key]: next })
  return <div className="request-filters" aria-label="Filter requests">
    <label>Search<input type="search" value={value.query} onChange={(event) => update('query', event.target.value)} placeholder="Subject, class, date, notes …" /></label>
    <label>Status<select value={value.status} onChange={(event) => update('status', event.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="filled">Filled</option><option value="closed">Closed</option></select></label>
    <label>Class<select value={value.grade} onChange={(event) => update('grade', event.target.value)}><option value="all">Alle Classn</option>{grades.map((grade) => <option key={grade} value={grade}>{grade}</option>)}</select></label>
    <div className="filter-summary" role="status">{count} of {total} requests</div>
    <button type="button" className="secondary" onClick={() => onChange({ query: '', status: 'all', grade: 'all' })}>Reset filters</button>
  </div>
}
