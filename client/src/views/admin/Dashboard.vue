<template>
  <div class="admin-page">
    <div class="admin-layout">
      <Sidebar />
      <main class="admin-main">
        <header class="admin-header-bar">
          <div class="header-content">
            <h1>仪表板</h1>
            <div class="header-actions">
              <span class="admin-welcome">欢迎，{{ authStore.user?.username }}</span>
              <form action="/admin/logout" method="POST" style="display: inline;" @submit.prevent="handleLogout">
                <button type="submit" class="btn btn-outline btn-sm">退出登录</button>
              </form>
            </div>
          </div>
        </header>

        <div class="admin-content">
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-icon">👥</div>
              <div class="stat-details">
                <h3 class="stat-value">{{ stats.userCount }}</h3>
                <p class="stat-label">用户总数</p>
              </div>
            </div>
            <div class="stat-card">
              <div class="stat-icon">💬</div>
              <div class="stat-details">
                <h3 class="stat-value">{{ stats.messageCount }}</h3>
                <p class="stat-label">留言总数</p>
              </div>
            </div>
            <div class="stat-card">
              <div class="stat-icon">📅</div>
              <div class="stat-details">
                <h3 class="stat-value">{{ stats.todayMessageCount }}</h3>
                <p class="stat-label">今日新增</p>
              </div>
            </div>
            <div class="stat-card">
              <div class="stat-icon">🔑</div>
              <div class="stat-details">
                <h3 class="stat-value">{{ stats.pendingTotpRequests }}</h3>
                <p class="stat-label">待处理解绑申请</p>
              </div>
            </div>
          </div>

          <div class="card">
            <h3 class="card-title">🚀 快捷操作</h3>
            <div class="quick-actions">
              <router-link to="/admin/users" class="quick-action">
                <span class="action-icon">👥</span>
                <span class="action-text">用户管理</span>
              </router-link>
              <router-link to="/admin/messages" class="quick-action">
                <span class="action-icon">💬</span>
                <span class="action-text">留言管理</span>
              </router-link>
              <router-link to="/" class="quick-action">
                <span class="action-icon">🏠</span>
                <span class="action-text">查看前台</span>
              </router-link>
              <router-link to="/admin/totp-requests" class="quick-action">
                <span class="action-icon">🔑</span>
                <span class="action-text">解绑申请</span>
              </router-link>
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { authStore } from '../../stores/auth'
import { getAdminStats } from '../../api'
import Sidebar from '../../components/Sidebar.vue'

const router = useRouter()

const stats = ref({
  userCount: 0,
  messageCount: 0,
  todayMessageCount: 0
})

onMounted(async () => {
  try {
    const data = await getAdminStats()
    stats.value = data.stats
  } catch (e) {
    console.error('加载统计数据失败', e)
  }
})

async function handleLogout() {
  await authStore.logout()
  router.push('/admin/login')
}
</script>