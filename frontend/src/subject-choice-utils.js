/** Pure subject-choice helpers shared by registration and platform reviews. */
export const SUBJECT_LEVELS = [
  { id: 'primary', title: 'Primary School' },
  { id: 'kg', title: 'Kindergarten' },
]

export function visibleSubjectGroups(subjects = [], query = '') {
  const term = query.trim().toLocaleLowerCase('en')
  return SUBJECT_LEVELS.map((level) => ({
    ...level,
    subjects: subjects.filter((subject) =>
      subject.level === level.id &&
      (!term || subject.name.toLocaleLowerCase('en').includes(term))),
  })).filter((group) => group.subjects.length > 0)
}

export function countSelectedSubjects(subjects = [], selectedIds = []) {
  const selected = new Set(selectedIds)
  return subjects.filter((subject) => selected.has(subject.id + ':' + subject.level)).length
}
