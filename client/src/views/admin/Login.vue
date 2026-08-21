<template>
  <div class="auth-page">
    <div class="auth-container">
      <div class="auth-card fade-in">
        <div class="auth-header">
          <h1>🔐 管理员登录</h1>
          <p>请输入管理员账号密码</p>
        </div>

        <Alert v-if="errorMsg" type="error" :message="errorMsg" />
        <Alert v-if="lockMsg" type="error" :message="lockMsg" />

        <!-- 两步验证码输入 -->
        <form v-if="requireTotp" @submit.prevent="handleTotpVerify" class="auth-form">
          <div class="form-group">
            <label for="totpCode">两步验证码</label>
            <input
              type="text"
              id="totpCode"
              v-model="totpCode"
              placeholder="请输入 6 位验证码"
              inputmode="numeric"
              maxlength="6"
              autocomplete="one-time-code"
              :disabled="lockRemaining > 0"
              required
            >
          </div>
          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="loading || lockRemaining > 0">
            {{ lockRemaining > 0 ? `锁定中（${lockRemaining}s）` : (loading ? '验证中...' : '验证并登录') }}
          </button>
          <button type="button" class="btn btn-outline btn-block" @click="resetTotp" :disabled="loading">
            返回账号登录
          </button>
        </form>

        <!-- 账号密码登录 -->
        <form v-else @submit.prevent="handleSubmit" class="auth-form">
          <div class="form-group">
            <label for="username">用户名</label>
            <input
              type="text"
              id="username"
              v-model="username"
              placeholder="请输入用户名"
              :disabled="lockRemaining > 0"
              required
            >
          </div>

          <div class="form-group">
            <label for="password">密码</label>
            <input
              type="password"
              id="password"
              v-model="password"
              placeholder="请输入密码"
              :disabled="lockRemaining > 0"
              required
            >
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="loading || lockRemaining > 0">
            {{ lockRemaining > 0 ? `锁定中（${lockRemaining}s）` : (loading ? '登录中...' : '登录') }}
          </button>
        </form>

        <div class="auth-footer">
          <router-link to="/" class="back-link">← 返回首页</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { authStore } from '../../stores/auth'
import { verifyLoginTotp } from '../../api'
import Alert from '../../components/Alert.vue'

const router = useRouter()

const username = ref('')
const password = ref('')
const loading = ref(false)
const errorMsg = ref('')
const lockMsg = ref('')
const lockRemaining = ref(0)
const requireTotp = ref(false)
const totpCode = ref('')
let lockTimer = null

function startLockCountdown(seconds) {
  lockRemaining.value = seconds
  lockMsg.value = `账号已被锁定，请 ${seconds} 秒后重试`
  if (lockTimer) clearInterval(lockTimer)
  lockTimer = setInterval(() => {
    lockRemaining.value--
    if (lockRemaining.value <= 0) {
      clearInterval(lockTimer)
      lockTimer = null
      lockMsg.value = ''
      errorMsg.value = ''
    } else {
      lockMsg.value = `账号已被锁定，请 ${lockRemaining.value} 秒后重试`
    }
  }, 1000)
}

onUnmounted(() => {
  if (lockTimer) clearInterval(lockTimer)
})

async function handleSubmit() {
  if (lockRemaining.value > 0) return
  if (!username.value || !password.value) {
    errorMsg.value = '请填写用户名和密码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({
        username: username.value,
        password: password.value
      })
    })

    const data = await response.json()

    if (data.success) {
      await authStore.checkAuth()
      router.push(data.redirectUrl || '/admin/dashboard')
    } else if (data.requireTotp) {
      requireTotp.value = true
      totpCode.value = ''
      errorMsg.value = ''
    } else {
      errorMsg.value = data.error || '用户名或密码错误'
      if (data.locked && data.remainingSeconds > 0) {
        startLockCountdown(data.remainingSeconds)
        errorMsg.value = ''
      }
    }
  } catch (e) {
    errorMsg.value = '网络请求失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

async function handleTotpVerify() {
  if (lockRemaining.value > 0) return
  if (!totpCode.value || totpCode.value.length !== 6) {
    errorMsg.value = '请输入 6 位验证码'
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    const data = await verifyLoginTotp(totpCode.value)
    if (data.success) {
      await authStore.checkAuth()
      requireTotp.value = false
      totpCode.value = ''
      router.push(data.redirectUrl || '/admin/dashboard')
    } else {
      errorMsg.value = data.error || '验证码错误'
      totpCode.value = ''
      if (data.locked && data.remainingSeconds > 0) {
        startLockCountdown(data.remainingSeconds)
        errorMsg.value = ''
      }
    }
  } catch (e) {
    errorMsg.value = '网络请求失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function resetTotp() {
  requireTotp.value = false
  totpCode.value = ''
  errorMsg.value = ''
  lockMsg.value = ''
}
</script>