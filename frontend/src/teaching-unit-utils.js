export function localISODate(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const blankTeachingUnit = () => ({
  key: Math.random().toString(36).slice(2),
  date: '', grade_level: '', subject_id: '',
  start_time: '', end_time: '', note: '',
})

export function validateTeachingUnitGroup(title, units) {
  if (!title.trim()) return 'Enter a teaching group title.'
  if (units.length < 1 || units.length > 20) return 'Add between 1 and 20 lessons.'
  for (const [index, unit] of units.entries()) {
    if (!unit.date || !unit.grade_level || !unit.subject_id ||
        !unit.start_time || !unit.end_time) {
      return `Complete every required field for lesson ${index + 1}.`
    }
    if (unit.start_time >= unit.end_time) {
      return `The end time of lesson ${index + 1} must be after its start time.`
    }
    if (unit.date < localISODate()) {
      return `The date of lesson ${index + 1} cannot be in the past.`
    }
    for (const earlier of units.slice(0, index)) {
      if (unit.date === earlier.date && unit.grade_level === earlier.grade_level &&
          unit.start_time < earlier.end_time && earlier.start_time < unit.end_time) {
        return `Lesson ${index + 1} overlaps another lesson in the same class.`
      }
    }
  }
  return ''
}


/** UI hint only: server verifies qualification scopes again on submission. */
export function hasVerifiedLessonScope(unit, scopes = []) {
  const level = unit.grade_level.startsWith('KG') ? 'kg' : 'primary'
  return scopes.some((scope) => scope.subject_id === unit.subject_id && scope.school_level === level)
}


/** Counts refer to lesson statuses, not merely the surrounding group status. */
export function summarizeUnitStatuses(units = []) {
  return units.reduce((counts, unit) => {
    if (unit.status === 'filled') counts.filled += 1
    else if (unit.status === 'closed') counts.closed += 1
    else if (unit.status === 'open') counts.open += 1
    return counts
  }, { total: units.length, filled: 0, open: 0, closed: 0 })
}

export function teachingUnitStatusLabel(status) {
  return { open: 'Open', filled: 'Filled', closed: 'Closed' }[status] || status
}
