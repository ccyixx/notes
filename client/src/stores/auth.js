import { reactive } from 'vue'

export const authStore = reactive({
  user: null,
  isLoggedIn: false,
  isAdmin: false,

  setUser(userData) {
    this.user = userData
    this.isLoggedIn = !!userData
    this.isAdmin = userData?.role === 'admin'
  },

  clearUser() {
    this.user = null
    this.isLoggedIn = false
    this.isAdmin = false
  },

  async checkAuth() {
    try {
      const response = await fetch('/api/me', {
        credentials: 'include'
      })
      if (response.ok) {
        const data = await response.json()
        this.setUser(data.user)
      } else {
        this.clearUser()
      }
    } catch (error) {
      this.clearUser()
    }
  },

  async login(username, password, redirect = '/', captcha) {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({ username, password, redirect, captcha })
    })
    const data = await response.json()
    if (data.success) {
      await this.checkAuth()
    }
    return data
  },

  async logout() {
    await fetch('/api/logout', {
      method: 'POST',
      credentials: 'include'
    })
    this.clearUser()
  }
})