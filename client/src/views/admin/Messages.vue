<template>
  <div class="admin-page">
    <div class="admin-layout">
      <Sidebar />
      <main class="admin-main">
        <header class="admin-header-bar">
          <div class="header-content">
            <h1>留言管理</h1>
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
            <h3 class="card-title">💬 留言列表 ({{ messages.length }})</h3>
            <div v-if="messages.length === 0" class="empty-state">
              <div class="empty-icon">💬</div>
              <p>暂无留言</p>
            </div>
            <div v-else class="table-container">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>作者</th>
                    <th>内容</th>
                    <th>时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="msg in messages" :key="msg.id" :data-id="msg.id">
                    <td>{{ msg.id }}</td>
                    <td>{{ msg.username }}</td>
                    <td class="content-cell">{{ msg.content }}</td>
                    <td>{{ formatDate(msg.created_at) }}</td>
                    <td>
                      <button class="btn btn-danger btn-sm" @click="deleteMessage(msg.id)">删除</button>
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
import { getAdminMessages, deleteAdminMessage as apiDeleteMessage } from '../../api'
import Sidebar from '../../components/Sidebar.vue'

const router = useRouter()

const messages = ref([])

onMounted(async () => {
  await loadMessages()
})

async function loadMessages() {
  try {
    const data = await getAdminMessages()
    messages.value = data.messages
  } catch (e) {
    console.error('加载留言列表失败', e)
  }
}

async function deleteMessage(id) {
  if (!confirm('确定要删除这条留言吗？')) return
  try {
    await apiDeleteMessage(id)
    messages.value = messages.value.filter(m => m.id !== id)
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
</script>