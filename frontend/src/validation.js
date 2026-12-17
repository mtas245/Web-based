/** Return a user-facing error, or null for a valid optional lesson time slot. */
export function validateTimeRange(start, end) {
  if (!start && !end) return null
  if (!start || !end) return 'Enter both the start and end time of the lesson.'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end)) {
    return 'Enter valid times in HH:MM format.'
  }
  if (end <= start) return 'The end time must be later than the start time.'
  return null
}
