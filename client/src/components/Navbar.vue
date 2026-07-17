<template>
  <nav class="navbar">
    <div class="container">
      <router-link to="/" class="logo">📝 留言板</router-link>
      <div class="nav-links">
        <template v-if="authStore.isLoggedIn">
          <span class="welcome-text">欢迎，{{ authStore.user?.username }}</span>
          <router-link to="/profile" class="nav-link">个人中心</router-link>
          <form action="/logout" method="POST" style="display: inline;" @submit.prevent="handleLogout">
            <button type="submit" class="btn btn-outline btn-sm">退出登录</button>
          </form>
          <router-link v-if="authStore.isAdmin" to="/admin/dashboard" class="btn btn-primary btn-sm">
            管理后台
          </router-link>
        </template>
        <template v-else>
          <router-link to="/login" class="nav-link">登录</router-link>
          <router-link to="/register" class="btn btn-primary btn-sm">注册</router-link>
        </template>
      </div>
    </div>
  </nav>
</template>

<script setup>
import { authStore } from '../stores/auth'
import { useRouter } from 'vue-router'

const router = useRouter()

async function handleLogout() {
  await authStore.logout()
  router.push('/')
}
</script>