const API_BASE = ''

export async function apiFetch(url, options = {}) {
  const defaultOptions = {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    }
  }

  const mergedOptions = {
    ...defaultOptions,
    ...options,
    headers: {
      ...defaultOptions.headers,
      ...options.headers
    }
  }

  const response = await fetch(API_BASE + url, mergedOptions)
  return response
}

export async function getMessages() {
  const response = await apiFetch('/api/messages')
  return response.json()
}

export async function createMessage(content) {
  const response = await apiFetch('/api/message', {
    method: 'POST',
    body: JSON.stringify({ content })
  })
  return response.json()
}

export async function deleteMessage(id) {
  const response = await apiFetch(`/api/message/${id}`, {
    method: 'DELETE'
  })
  return response.json()
}

export async function getProfile() {
  const response = await apiFetch('/api/profile')
  return response.json()
}

export async function updateProfile(data) {
  const response = await apiFetch('/api/profile', {
    method: 'POST',
    body: JSON.stringify(data)
  })
  return response.json()
}

export async function getAdminStats() {
  const response = await apiFetch('/api/admin/stats')
  return response.json()
}

export async function getAdminUsers() {
  const response = await apiFetch('/api/admin/users')
  return response.json()
}

export async function toggleUserStatus(userId) {
  const response = await apiFetch(`/api/admin/users/${userId}/status`, {
    method: 'PUT'
  })
  return response.json()
}

export async function deleteUser(userId) {
  const response = await apiFetch(`/api/admin/users/${userId}`, {
    method: 'DELETE'
  })
  return response.json()
}

export async function getAdminMessages() {
  const response = await apiFetch('/api/admin/messages')
  return response.json()
}

export async function deleteAdminMessage(id) {
  const response = await apiFetch(`/api/admin/messages/${id}`, {
    method: 'DELETE'
  })
  return response.json()
}