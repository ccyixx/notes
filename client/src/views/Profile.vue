<template>
  <div>
    <Navbar />
    <main class="main-content">
      <div class="container">
        <Alert v-if="success" type="success" message="✅ 更新成功！" />
        <Alert v-if="error" type="error" message="❌ 更新失败，请稍后重试" />

        <div class="profile-section">
          <div class="card profile-card fade-in">
            <div class="profile-header">
              <div class="profile-avatar">{{ profileUser?.username?.charAt(0)?.toUpperCase() }}</div>
              <div class="profile-info">
                <h2 class="profile-name">{{ profileUser?.username }}</h2>
                <p class="profile-join-date">加入于 {{ formatDate(profileUser?.created_at) }}</p>
              </div>
            </div>

            <div class="profile-details">
              <h3>📋 个人信息</h3>
              <form @submit.prevent="updateProfile" class="profile-form">
                <div class="form-group">
                  <label>用户名</label>
                  <input type="text" :value="profileUser?.username" disabled class="disabled-input">
                </div>
                <div class="form-group">
                  <label>邮箱</label>
                  <input type="email" v-model="email" placeholder="请输入邮箱">
                </div>
                <button type="submit" class="btn btn-primary">保存修改</button>
              </form>
            </div>
          </div>

          <div class="card fade-in">
            <h3 class="card-title">💬 我的留言 ({{ messages.length }})</h3>
            <div v-if="messages.length === 0" class="empty-state">
              <div class="empty-icon">📝</div>
              <p>你还没有发表过留言</p>
              <router-link to="/" class="btn btn-primary btn-sm">去发表留言</router-link>
            </div>
            <div v-else class="my-messages-list">
              <div v-for="msg in messages" :key="msg.id" class="my-message-item">
                <div class="my-message-content">{{ msg.content }}</div>
                <div class="my-message-meta">
                  <span class="message-time">{{ formatDate(msg.created_at) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
    <Footer />
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { getProfile, updateProfile as apiUpdateProfile } from '../api'
import Navbar from '../components/Navbar.vue'
import Footer from '../components/Footer.vue'
import Alert from '../components/Alert.vue'

const route = useRoute()

const profileUser = ref(null)
const messages = ref([])
const email = ref('')
const success = ref(false)
const error = ref(false)

onMounted(async () => {
  await loadProfile()
  if (route.query.success) {
    success.value = true
    setTimeout(() => success.value = false, 3000)
  }
  if (route.query.error) {
    error.value = true
    setTimeout(() => error.value = false, 3000)
  }
})

async function loadProfile() {
  try {
    const data = await getProfile()
    profileUser.value = data.user
    messages.value = data.messages
    email.value = data.user?.email || ''
  } catch (e) {
    console.error('加载个人资料失败', e)
  }
}

async function updateProfile() {
  try {
    await apiUpdateProfile({ email: email.value })
    success.value = true
    setTimeout(() => success.value = false, 3000)
  } catch (e) {
    error.value = true
    setTimeout(() => error.value = false, 3000)
  }
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('zh-CN')
}
</script>