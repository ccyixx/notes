<template>
  <div class="auth-page">
    <div class="auth-container">
      <div class="auth-card fade-in">
        <div class="auth-header">
          <h1>🎉 创建账号</h1>
          <p>加入我们，开始分享你的想法</p>
        </div>

        <Alert v-if="errorMsg" type="error" :message="errorMsg" />

        <form @submit.prevent="handleSubmit" class="auth-form">
          <div class="form-group">
            <label for="username">用户名 *</label>
            <input
              type="text"
              id="username"
              v-model="username"
              placeholder="请输入用户名"
              required
            >
          </div>

          <div class="form-group">
            <label for="email">邮箱（可选）</label>
            <input
              type="email"
              id="email"
              v-model="email"
              placeholder="请输入邮箱"
            >
          </div>

          <div class="form-group">
            <label for="password">密码 *</label>
            <input
              type="password"
              id="password"
              v-model="password"
              placeholder="至少6位密码"
              required
              minlength="6"
            >
          </div>

          <div class="form-group">
            <label for="confirmPassword">确认密码 *</label>
            <input
              type="password"
              id="confirmPassword"
              v-model="confirmPassword"
              placeholder="再次输入密码"
              required
            >
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="loading">
            {{ loading ? '注册中...' : '注册账号' }}
          </button>
        </form>

        <div class="auth-footer">
          <p>已有账号？<router-link to="/login">立即登录</router-link></p>
          <router-link to="/" class="back-link">← 返回首页</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { authStore } from '../stores/auth'
import Alert from '../components/Alert.vue'

const router = useRouter()

const username = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleSubmit() {
  if (!username.value || !password.value || !confirmPassword.value) {
    errorMsg.value = '请填写完整信息'
    return
  }

  if (password.value !== confirmPassword.value) {
    errorMsg.value = '两次密码输入不一致'
    return
  }

  if (password.value.length < 6) {
    errorMsg.value = '密码长度至少6位'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({
        username: username.value,
        email: email.value,
        password: password.value,
        confirmPassword: confirmPassword.value
      })
    })

    const data = await response.json()

    if (data.success) {
      await authStore.checkAuth()
      router.push(data.redirectUrl)
    } else {
      errorMsg.value = data.error || '注册失败，请稍后重试'
    }
  } catch (e) {
    errorMsg.value = '网络请求失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>