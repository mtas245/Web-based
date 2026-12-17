export function checkQualificationFiles(files, existingCount) {
  if (!files.length) return 'Select at least one file.'
  if (files.length + existingCount > 3) return 'You can upload no more than three documents in total.'
  for (const file of files) {
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(extension)) {
      return 'Only PDF, JPG and PNG files are allowed.'
    }
    if (!file.size || file.size > 10 * 1024 * 1024) {
      return 'Each file must be between 1 byte and 10 MB.'
    }
  }
  return ''
}

export function validReview(decision, scopes, note) {
  if (decision === 'verified' && !scopes.length) {
    return 'Select at least one verified subject and school-level permission.'
  }
  if (decision !== 'verified' && !note.trim()) {
    return 'Please provide a reason for this review decision.'
  }
  return ''
}
