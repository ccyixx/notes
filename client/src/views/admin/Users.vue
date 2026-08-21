<template>
  <div class="admin-page">
    <div class="admin-layout">
      <Sidebar />
      <main class="admin-main">
        <header class="admin-header-bar">
          <div class="header-content">
            <h1>用户管理</h1>
            <div class="header-actions">
              <span class="admin-welcome">欢迎，{{ authStore.user?.username }}</span>
              <form action="/admin/logout" method="POST" style="display: inline;" @submit.prevent="handleLogout">
                <button type="submit" class="btn btn-outline btn-sm">退出登录</button>
              </form>
            </div>
          </div>
        </header>

        <div class="admin-content">
          <div class="card">
            <h3 class="card-title">👥 用户列表 ({{ users.length }})</h3>
            <div v-if="users.length === 0" class="empty-state">
              <div class="empty-icon">👥</div>
              <p>暂无用户</p>
            </div>
            <div v-else class="table-container">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>用户名</th>
                    <th>邮箱</th>
                    <th>角色</th>
                    <th>状态</th>
                    <th>TOTP</th>
                    <th>最近登录</th>
                    <th>注册时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="u in users" :key="u.id" :data-id="u.id">
                    <td>{{ u.id }}</td>
                    <td>
                      <div class="user-cell">
                        <span class="user-avatar" :style="{ background: getAvatarColor(u.username) }">{{ u.username.charAt(0).toUpperCase() }}</span>
                        <span>{{ u.username }}</span>
                      </div>
                    </td>
                    <td>{{ u.email || '-' }}</td>
                    <td>
                      <span :class="['badge', u.role === 'admin' ? 'badge-primary' : 'badge-secondary']">
                        {{ u.role === 'admin' ? '管理员' : '普通用户' }}
                      </span>
                    </td>
                    <td>
                      <button class="status-toggle" @click="toggleStatus(u.id)">
                        <span :class="['status-dot', u.status === 1 ? 'active' : 'inactive']"></span>
                        {{ u.status === 1 ? '正常' : '禁用' }}
                      </button>
                    </td>
                    <td>
                      <span :class="['badge', u.totp_enabled ? 'badge-success' : 'badge-secondary']">
                        {{ u.totp_enabled ? '已启用' : '未启用' }}
                      </span>
                    </td>
                    <td>{{ formatDate(u.last_login) || '-' }}</td>
                    <td>{{ formatDate(u.created_at) }}</td>
                    <td>
                      <button
                        v-if="u.role !== 'admin' && u.id !== authStore.user?.id"
                        class="btn btn-danger btn-sm"
                        @click="deleteUser(u.id)"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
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
import { getAdminUsers, toggleUserStatus as apiToggleStatus, deleteUser as apiDeleteUser } from '../../api'
import Sidebar from '../../components/Sidebar.vue'

const router = useRouter()

const users = ref([])

onMounted(async () => {
  await loadUsers()
})

async function loadUsers() {
  try {
    const data = await getAdminUsers()
    users.value = data.users
  } catch (e) {
    console.error('加载用户列表失败', e)
  }
}

async function toggleStatus(userId) {
  try {
    await apiToggleStatus(userId)
    await loadUsers()
  } catch (e) {
    alert('操作失败，请稍后重试')
  }
}

async function deleteUser(userId) {
  if (!confirm('确定要删除该用户吗？该用户的所有留言也将被删除！')) return
  try {
    await apiDeleteUser(userId)
    users.value = users.value.filter(u => u.id !== userId)
  } catch (e) {
    alert('删除失败，请稍后重试')
  }
}

async function handleLogout() {
  await authStore.logout()
  router.push('/admin/login')
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleString('zh-CN')
}

const avatarColors = [
  '#FFB3BA', '#BAFFC9', '#BAE1FF', '#FFFFBA',
  '#E8BAFF', '#FFD4BA', '#BAFFF5', '#FFC8E8'
]
function getAvatarColor(username) {
  if (!username) return 'linear-gradient(135deg, var(--primary-color), var(--primary-soft))'
  let hash = 0
  for (let i = 0; i < username.length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash)
  }
  const idx = Math.abs(hash) % avatarColors.length
  return avatarColors[idx]
}
</script>