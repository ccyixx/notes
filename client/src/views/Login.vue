<template>
  <div class="auth-page">
    <div class="auth-container">
      <div class="auth-card fade-in">
        <div class="auth-header">
          <h1>👋 欢迎回来</h1>
          <p>登录你的账号，继续分享你的想法</p>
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

          <div v-if="requireCaptcha" class="form-group captcha-group">
            <label for="captcha">验证码</label>
            <div class="captcha-row">
              <input
                type="text"
                id="captcha"
                v-model="captcha"
                placeholder="请输入验证码"
                :disabled="lockRemaining > 0"
                required
              >
              <div class="captcha-img" @click="refreshCaptcha" v-html="captchaSvg" title="点击刷新验证码"></div>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="loading || lockRemaining > 0">
            {{ lockRemaining > 0 ? `锁定中（${lockRemaining}s）` : (loading ? '登录中...' : '登录') }}
          </button>
        </form>

        <div class="auth-footer">
          <p>还没有账号？<router-link to="/register">立即注册</router-link></p>
          <router-link to="/" class="back-link">← 返回首页</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { authStore } from '../stores/auth'
import { verifyLoginTotp } from '../api'
import Alert from '../components/Alert.vue'

const router = useRouter()
const route = useRoute()

const username = ref('')
const password = ref('')
const captcha = ref('')
const captchaSvg = ref('')
const requireCaptcha = ref(false)
const loading = ref(false)
const errorMsg = ref('')
const lockMsg = ref('')
const lockRemaining = ref(0)
const attemptCount = ref({ user: 0, ip: 0 })
let lockTimer = null

// 两步验证相关状态
const requireTotp = ref(false)
const totpCode = ref('')

// 切换用户名时重置验证码与计数（不同用户间互不影响）
watch(username, () => {
  if (lockRemaining.value > 0) return
  requireCaptcha.value = false
  captcha.value = ''
  captchaSvg.value = ''
  attemptCount.value = { user: 0, ip: 0 }
  errorMsg.value = ''
})

async function refreshCaptcha() {
  try {
    const res = await fetch('/api/captcha', { credentials: 'include' })
    const data = await res.json()
    if (data.success) captchaSvg.value = data.svg
  } catch (e) {
    console.error('获取验证码失败')
  }
}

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
  if (requireCaptcha.value && !captcha.value) {
    errorMsg.value = '请输入验证码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    const redirect = route.query.redirect || '/'
    const data = await authStore.login(username.value, password.value, redirect, captcha.value)

    if (data.attemptCount) {
      attemptCount.value = data.attemptCount
    }

    if (data.success) {
      requireCaptcha.value = false
      captcha.value = ''
      captchaSvg.value = ''
      router.push(data.redirectUrl)
    } else if (data.requireTotp) {
      // 密码正确但已启用两步验证，切换到验证码输入
      requireTotp.value = true
      totpCode.value = ''
      errorMsg.value = ''
      requireCaptcha.value = false
      captcha.value = ''
      captchaSvg.value = ''
    } else {
      errorMsg.value = data.error || '登录失败，请稍后重试'
      if (data.requireCaptcha) {
        requireCaptcha.value = true
        captcha.value = ''
        await refreshCaptcha()
      } else {
        // 后端返回未要求验证码（切换用户或未达阈值）→ 清理旧的验证码 UI 状态，避免用户间互相污染
        requireCaptcha.value = false
        captcha.value = ''
        captchaSvg.value = ''
      }
      if (data.locked && data.remainingSeconds > 0) {
        startLockCountdown(data.remainingSeconds)
        errorMsg.value = ''
      } else {
        lockMsg.value = ''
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
      router.push(data.redirectUrl || '/')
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

<style scoped>
.captcha-row {
  display: flex;
  gap: 10px;
  align-items: center;
}
.captcha-row input {
  flex: 1;
}
.captcha-img {
  height: 40px;
  width: 120px;
  cursor: pointer;
  border: 1px solid #ddd;
  border-radius: 4px;
  overflow: hidden;
  background: #f0f0f0;
}
.captcha-img :deep(svg) {
  width: 100%;
  height: 100%;
}
</style>