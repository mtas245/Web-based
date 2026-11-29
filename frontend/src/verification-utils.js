export function checkQualificationFiles(files, existingCount) {
  if (!files.length) return 'Bitte wähle mindestens eine Datei aus.'
  if (files.length + existingCount > 3) return 'Es sind maximal drei Nachweise insgesamt erlaubt.'
  for (const file of files) {
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(extension)) {
      return 'Nur PDF-, JPG- und PNG-Dateien sind erlaubt.'
    }
    if (!file.size || file.size > 10 * 1024 * 1024) {
      return 'Jede Datei muss zwischen 1 Byte und 10 MB gross sein.'
    }
  }
  return ''
}

export function validReview(decision, scopes, note) {
  if (decision === 'verified' && !scopes.length) {
    return 'Wähle mindestens eine geprüfte Fach-/Schulstufenfreigabe.'
  }
  if (decision !== 'verified' && !note.trim()) {
    return 'Bitte begründe den Prüfentscheid.'
  }
  return ''
}
