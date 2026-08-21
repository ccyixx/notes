<template>
  <aside class="sidebar">
    <div class="sidebar-header">
      <h2>⚙️ 管理后台</h2>
    </div>
    <nav class="sidebar-nav">
      <router-link to="/admin/dashboard" class="sidebar-link" :class="{ active: $route.path === '/admin/dashboard' }">
        <span>📊 仪表板</span>
      </router-link>
      <router-link to="/admin/users" class="sidebar-link" :class="{ active: $route.path === '/admin/users' }">
        <span>👥 用户管理</span>
      </router-link>
      <router-link to="/admin/messages" class="sidebar-link" :class="{ active: $route.path === '/admin/messages' }">
        <span>💬 留言管理</span>
      </router-link>
      <router-link to="/admin/totp-requests" class="sidebar-link sidebar-link-with-badge" :class="{ active: $route.path === '/admin/totp-requests' }">
        <span>🔑 解绑申请</span>
        <span v-if="pendingCount > 0" class="badge-dot">{{ pendingCount }}</span>
      </router-link>
      <router-link to="/" class="sidebar-link">
        <span>🏠 返回首页</span>
      </router-link>
    </nav>
  </aside>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { getAdminStats } from '../api'

const pendingCount = ref(0)

onMounted(async () => {
  await fetchPendingCount()
})

async function fetchPendingCount() {
  try {
    const data = await getAdminStats()
    pendingCount.value = data.stats?.pendingTotpRequests || 0
  } catch (e) {
    console.error('获取待处理申请数失败', e)
  }
}
</script>

<style scoped>
.sidebar-link-with-badge {
  display: flex !important;
  align-items: center;
  justify-content: space-between;
}
.badge-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: #ef4444;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}
</style>