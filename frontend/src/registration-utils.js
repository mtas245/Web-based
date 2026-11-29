export const REGISTRATION_STEPS = [
  'Konto', 'Ausbildung', 'Nachweise', 'Unterrichtsprofil', 'Überprüfung',
]

export function checkRegistrationStep(step, data) {
  if (step === 0) {
    if (!data.full_name.trim() || !data.email.trim() || !data.phone.trim()) {
      return 'Bitte fülle alle Kontaktdaten aus.'
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
      return 'Bitte gib eine gültige E-Mail-Adresse ein.'
    }
    if (data.password.length < 8 || new TextEncoder().encode(data.password).length > 72) {
      return 'Das Passwort muss mindestens 8 Zeichen und maximal 72 UTF-8-Bytes lang sein.'
    }
    if (data.password !== data.confirm) return 'Die Passwörter stimmen nicht überein.'
  }
  if (step === 1) {
    if (!['qualified_teacher', 'student'].includes(data.teacher_type)) {
      return 'Bitte wähle deinen Ausbildungsstatus.'
    }
    if (!data.institution.trim() || !data.program_name.trim()) {
      return 'Bitte gib die Ausbildungsinstitution und den Abschluss bzw. Studiengang an.'
    }
    if (data.teacher_type === 'student' &&
        (!Number.isInteger(Number(data.study_semester)) || Number(data.study_semester) < 1 ||
         Number(data.study_semester) > 14)) {
      return 'Bitte gib ein Studiensemester zwischen 1 und 14 an.'
    }
  }
  if (step === 2) {
    if (data.documents.length < 1 || data.documents.length > 3) {
      return 'Bitte lade ein bis drei Ausbildungsnachweise hoch.'
    }
    for (const file of data.documents) {
      if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return 'Nur PDF, JPG oder PNG sind erlaubt.'
      if (file.size < 1 || file.size > 10 * 1024 * 1024) {
        return 'Jeder Nachweis muss zwischen 1 Byte und 10 MB gross sein.'
      }
    }
  }
  if (step === 3) {
    if (!data.subject_ids.length) return 'Bitte wähle mindestens ein gewünschtes Unterrichtsfach.'
    if (Number(data.years_experience) < 0 || Number(data.years_experience) > 60 ||
        !Number.isInteger(Number(data.years_experience))) {
      return 'Bitte gib eine gültige Anzahl Erfahrungsjahre zwischen 0 und 60 an.'
    }
  }
  return ''
}
