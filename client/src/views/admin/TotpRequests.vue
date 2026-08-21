<template>
  <div class="admin-page">
    <div class="admin-layout">
      <Sidebar />
      <main class="admin-main">
        <header class="admin-header-bar">
          <div class="header-content">
            <h1>TOTP 解绑申请</h1>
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
            <div class="filter-tabs">
              <button
                v-for="tab in filterTabs"
                :key="tab.value"
                :class="['filter-tab', { active: currentFilter === tab.value }]"
                @click="currentFilter = tab.value; loadRequests()"
              >
                {{ tab.label }}
              </button>
            </div>

            <div v-if="requests.length === 0" class="empty-state">
              <div class="empty-icon">📋</div>
              <p>暂无申请记录</p>
            </div>
            <div v-else class="table-container">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>用户名</th>
                    <th>原因</th>
                    <th>状态</th>
                    <th>申请时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in requests" :key="r.id">
                    <td>{{ r.id }}</td>
                    <td>
                      <div class="user-cell">
                        <span class="user-avatar">{{ r.username?.charAt(0)?.toUpperCase() }}</span>
                        <span>{{ r.username }}</span>
                      </div>
                    </td>
                    <td>{{ r.reason }}</td>
                    <td>
                      <span :class="['badge', statusBadge(r.status)]">
                        {{ statusLabel(r.status) }}
                      </span>
                    </td>
                    <td>{{ formatDate(r.created_at) }}</td>
                    <td>
                      <button
                        v-if="r.status === 'pending'"
                        class="btn btn-success btn-sm"
                        style="margin-right: 4px;"
                        @click="handleApprove(r.id)"
                        :disabled="loading"
                      >
                        批准解绑
                      </button>
                      <button
                        v-if="r.status === 'pending'"
                        class="btn btn-danger btn-sm"
                        @click="handleReject(r.id)"
                        :disabled="loading"
                      >
                        拒绝
                      </button>
                      <span v-else class="text-muted">已处理</span>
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
import { getAdminTotpRequests, approveTotpRequest, rejectTotpRequest } from '../../api'
import Sidebar from '../../components/Sidebar.vue'

const router = useRouter()

const requests = ref([])
const loading = ref(false)
const currentFilter = ref('pending')

const filterTabs = [
  { value: 'pending', label: '待处理' },
  { value: 'approved', label: '已批准' },
  { value: 'rejected', label: '已拒绝' },
  { value: '', label: '全部' }
]

onMounted(async () => {
  await loadRequests()
})

async function loadRequests() {
  try {
    const data = await getAdminTotpRequests(currentFilter.value)
    requests.value = data.requests
  } catch (e) {
    console.error('加载申请列表失败', e)
  }
}

function statusBadge(status) {
  return status === 'pending' ? 'badge-warning' : status === 'approved' ? 'badge-success' : 'badge-danger'
}

function statusLabel(status) {
  return status === 'pending' ? '待处理' : status === 'approved' ? '已批准' : '已拒绝'
}

async function handleApprove(requestId) {
  if (!confirm('确定批准该解绑申请？用户的两步验证将被解除。')) return
  loading.value = true
  try {
    const data = await approveTotpRequest(requestId)
    if (data.success) {
      await loadRequests()
    } else {
      alert(data.error || '操作失败')
    }
  } catch (e) {
    alert('网络请求失败')
  } finally {
    loading.value = false
  }
}

async function handleReject(requestId) {
  if (!confirm('确定拒绝该解绑申请？')) return
  loading.value = true
  try {
    const data = await rejectTotpRequest(requestId)
    if (data.success) {
      await loadRequests()
    } else {
      alert(data.error || '操作失败')
    }
  } catch (e) {
    alert('网络请求失败')
  } finally {
    loading.value = false
  }
}

async function handleLogout() {
  await authStore.logout()
  router.push('/admin/login')
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleString('zh-CN')
}
</script>

<style scoped>
.filter-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.filter-tab {
  padding: 6px 16px;
  border: 1px solid #dee2e6;
  border-radius: 20px;
  background: #fff;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}
.filter-tab:hover {
  background: #f0f0f0;
}
.filter-tab.active {
  background: #4f46e5;
  color: #fff;
  border-color: #4f46e5;
}
.text-muted {
  color: #999;
  font-size: 13px;
}
.btn-success {
  background: #10b981;
  color: #fff;
  border: none;
  padding: 4px 12px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
}
.btn-success:hover {
  background: #059669;
}
.btn-success:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>