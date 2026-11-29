import React, { useState } from 'react'
import { countSelectedSubjects, visibleSubjectGroups } from './subject-choice-utils'
import './subject-choice.css'

/** Reusable, accessible subject picker; visual filtering never changes selected values. */
export default function SubjectChoiceGrid({
  subjects = [], selectedKeys = [], onToggle, disabled = false, label = 'Unterrichtsfächer',
}) {
  const [query, setQuery] = useState('')
  const groups = visibleSubjectGroups(subjects, query)
  const selectedCount = countSelectedSubjects(subjects, selectedKeys)
  const keys = new Set(selectedKeys)

  return <div className="subject-choice">
    <div className="subject-choice-toolbar">
      <label className="subject-choice-search">
        <span>Fächer suchen</span>
        <input type="search" value={query} disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="z. B. Mathematik" aria-label={`${label} durchsuchen`} />
      </label>
      <span className="subject-choice-count" role="status">{selectedCount} ausgewählt</span>
    </div>
    <div className="subject-choice-groups">
      {groups.map((group) => <section className="subject-choice-group" key={group.id}
        aria-label={group.title}>
        <h4>{group.title} <span>{group.subjects.length}</span></h4>
        <div className="subject-choice-grid">
          {group.subjects.map((subject) => {
            const id = subject.id + ':' + subject.level
            const checked = keys.has(id)
            return <label key={id} className={'subject-choice-option' + (checked ? ' selected' : '')}>
              <input type="checkbox" checked={checked} disabled={disabled}
                onChange={() => onToggle(subject)} />
              <span className="subject-choice-option-name">{subject.name}</span>
            </label>
          })}
        </div>
      </section>)}
      {!groups.length && <p className="subject-choice-empty">Keine Fächer zu dieser Suche gefunden.</p>}
    </div>
    <p className="subject-choice-help">Du kannst mehrere Fächer auswählen. Die Suche verändert deine Auswahl nicht.</p>
  </div>
}
