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

export async function getMessages(page = 1, limit = 20) {
  const response = await apiFetch(`/api/messages?page=${page}&limit=${limit}`)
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

export async function updateMessage(id, content) {
  const response = await apiFetch(`/api/message/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ content })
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

export async function getAdminMessages(page = 1, limit = 20) {
  const response = await apiFetch(`/api/admin/messages?page=${page}&limit=${limit}`)
  return response.json()
}

export async function deleteAdminMessage(id) {
  const response = await apiFetch(`/api/admin/messages/${id}`, {
    method: 'DELETE'
  })
  return response.json()
}

// ==================== TOTP 两步验证 ====================

export async function getTotpStatus() {
  const response = await apiFetch('/api/totp/status')
  return response.json()
}

export async function setupTotp() {
  const response = await apiFetch('/api/totp/setup', { method: 'POST' })
  return response.json()
}

export async function enableTotp(code) {
  const response = await apiFetch('/api/totp/enable', {
    method: 'POST',
    body: JSON.stringify({ code })
  })
  return response.json()
}

export async function disableTotp(password) {
  const response = await apiFetch('/api/totp/disable', {
    method: 'POST',
    body: JSON.stringify({ password })
  })
  return response.json()
}

// 登录两步验证（用户/管理员通用，依赖 session 待定态）
export async function verifyLoginTotp(code) {
  const response = await apiFetch('/api/login/totp-verify', {
    method: 'POST',
    body: JSON.stringify({ code })
  })
  return response.json()
}

// ==================== TOTP 解绑申请 ====================

export async function submitUnbindRequest(reason) {
  const response = await apiFetch('/api/totp/unbind-request', {
    method: 'POST',
    body: JSON.stringify({ reason })
  })
  return response.json()
}

export async function getAdminTotpRequests(status) {
  const params = status ? `?status=${status}` : ''
  const response = await apiFetch(`/api/admin/totp-requests${params}`)
  return response.json()
}

export async function approveTotpRequest(requestId) {
  const response = await apiFetch(`/api/admin/totp-requests/${requestId}/approve`, {
    method: 'POST'
  })
  return response.json()
}

export async function rejectTotpRequest(requestId) {
  const response = await apiFetch(`/api/admin/totp-requests/${requestId}/reject`, {
    method: 'POST'
  })
  return response.json()
}

// ==================== 注册 & 管理员登录 ====================

export async function register(data) {
  const response = await apiFetch('/api/register', {
    method: 'POST',
    body: JSON.stringify(data)
  })
  return response.json()
}

export async function adminLogin(data) {
  const response = await apiFetch('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify(data)
  })
  return response.json()
}

// ==================== 密码修改 ====================

export async function changePassword(data) {
  const response = await apiFetch('/api/profile/password', {
    method: 'POST',
    body: JSON.stringify(data)
  })
  return response.json()
}