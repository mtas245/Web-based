/** Pure subject-choice helpers shared by registration and platform reviews. */
export const SUBJECT_LEVELS = [
  { id: 'primary', title: 'Primarstufe' },
  { id: 'kg', title: 'Kindergarten' },
]

export function visibleSubjectGroups(subjects = [], query = '') {
  const term = query.trim().toLocaleLowerCase('de-CH')
  return SUBJECT_LEVELS.map((level) => ({
    ...level,
    subjects: subjects.filter((subject) =>
      subject.level === level.id &&
      (!term || subject.name.toLocaleLowerCase('de-CH').includes(term))),
  })).filter((group) => group.subjects.length > 0)
}

export function countSelectedSubjects(subjects = [], selectedIds = []) {
  const selected = new Set(selectedIds)
  return subjects.filter((subject) => selected.has(subject.id + ':' + subject.level)).length
}
