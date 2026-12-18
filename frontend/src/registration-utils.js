export const REGISTRATION_STEPS = [
  'Account', 'Education', 'Documents', 'Teaching Profile', 'Review',
]

export function checkRegistrationStep(step, data) {
  if (step === 0) {
    if (!data.full_name.trim() || !data.email.trim() || !data.phone.trim()) {
      return 'Please complete all contact details.'
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
      return 'Please enter a valid email address.'
    }
    if (data.password.length < 8 || new TextEncoder().encode(data.password).length > 72) {
      return 'Your password must be at least 8 characters and at most 72 UTF-8 bytes.'
    }
    if (data.password !== data.confirm) return 'The passwords do not match.'
  }
  if (step === 1) {
    if (!['qualified_teacher', 'student'].includes(data.teacher_type)) {
      return 'Please select your education status.'
    }
    if (!data.institution.trim() || !data.program_name.trim()) {
      return 'Please enter your institution and qualification or degree programme.'
    }
    if (data.teacher_type === 'student' &&
        (!Number.isInteger(Number(data.study_semester)) || Number(data.study_semester) < 1 ||
         Number(data.study_semester) > 14)) {
      return 'Please enter a study semester between 1 and 14.'
    }
  }
  if (step === 2) {
    if (data.documents.length < 1 || data.documents.length > 3) {
      return 'Please upload between one and three qualification documents.'
    }
    for (const file of data.documents) {
      if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return 'Only PDF, JPG or PNG files are allowed.'
      if (file.size < 1 || file.size > 10 * 1024 * 1024) {
        return 'Each document must be between 1 byte and 10 MB.'
      }
    }
  }
  if (step === 3) {
    if (!data.subject_ids.length) return 'Please select at least one preferred teaching subject.'
    if (Number(data.years_experience) < 0 || Number(data.years_experience) > 60 ||
        !Number.isInteger(Number(data.years_experience))) {
      return 'Please enter a valid number of years of teaching experience (0–60).'
    }
  }
  return ''
}
