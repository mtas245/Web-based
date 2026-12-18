const BASE = '/api/v1'

export async function apiRequest(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData) && !(options.body instanceof URLSearchParams)) {
    headers.set('Content-Type', 'application/json')
  }

  let response
  try {
    response = await fetch(`${BASE}${path}`, { ...options, headers })
  } catch {
    throw new Error('Unable to connect to EduSub. Check your internet connection and try again.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    let detail = body.detail
    if (Array.isArray(detail)) detail = detail.map((item) => item.msg).join('; ')
    if (typeof detail !== 'string') detail = `HTTP ${response.status}`
    if (response.status === 401) {
      detail = path === '/auth/login'
        ? 'Email address or password is incorrect. Please check your details and try again.'
        : 'Your session is invalid or has expired. Please sign in again.'
    }
    if (response.status === 403) detail = 'You do not have permission to perform this action.'
    if (response.status === 429) detail = 'Too many requests. Please try again shortly.'
    if (response.status >= 500) detail = 'EduSub is temporarily unable to complete your request. Please try again.'
    throw new Error(detail)
  }

  if (response.status === 204) return null
  return response.json()
}

export function login(email, password) {
  const body = new URLSearchParams({ username: email, password })
  return apiRequest('/auth/login', { method: 'POST', body })
}
