<template>
  <div class="auth-page">
    <div class="auth-container">
      <div class="auth-card fade-in">
        <div class="auth-header">
          <h1>👋 欢迎回来</h1>
          <p>登录你的账号，继续分享你的想法</p>
        </div>

        <Alert v-if="errorMsg" type="error" :message="errorMsg" />

        <form @submit.prevent="handleSubmit" class="auth-form">
          <div class="form-group">
            <label for="username">用户名</label>
            <input
              type="text"
              id="username"
              v-model="username"
              placeholder="请输入用户名"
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
              required
            >
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="loading">
            {{ loading ? '登录中...' : '登录' }}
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
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { authStore } from '../stores/auth'
import Alert from '../components/Alert.vue'

const router = useRouter()
const route = useRoute()

const username = ref('')
const password = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleSubmit() {
  if (!username.value || !password.value) {
    errorMsg.value = '请填写用户名和密码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    const redirect = route.query.redirect || '/'
    const data = await authStore.login(username.value, password.value, redirect)

    if (data.success) {
      router.push(data.redirectUrl)
    } else {
      errorMsg.value = data.error || '登录失败，请稍后重试'
    }
  } catch (e) {
    errorMsg.value = '网络请求失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>