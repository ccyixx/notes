<template>
  <div>
    <Navbar />
    <main class="main-content">
      <div class="container">
        <Alert v-if="success" type="success" :message="successMessage" />
        <Alert v-if="error" type="error" :message="errorMessage" />

        <!-- 发表留言表单 -->
        <div v-if="authStore.isLoggedIn" class="card form-card fade-in">
          <h3 class="card-title"><i class="fas fa-feather-alt"></i> 发表留言</h3>
          <form @submit.prevent="submitMessage">
            <div class="form-group">
              <textarea
                v-model="content"
                placeholder="分享你的想法..."
                maxlength="500"
                required
              ></textarea>
              <div class="char-count">
                <span>{{ content.length }}</span>/500
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-lg" :disabled="submitting">
              <i class="fas fa-paper-plane"></i> {{ submitting ? '发布中...' : '发布留言' }}
            </button>
          </form>
        </div>

        <!-- 游客提示 -->
        <div v-else class="card guest-card fade-in">
          <div class="guest-card-content">
            <h3><i class="fas fa-seedling"></i> 欢迎来到留言板</h3>
            <p>登录后即可发表留言，与大家互动交流</p>
            <div class="guest-actions">
              <router-link to="/login" class="btn btn-primary">立即登录</router-link>
              <router-link to="/register" class="btn btn-outline">注册账号</router-link>
            </div>
          </div>
        </div>

        <!-- 留言列表 -->
        <div class="messages-section">
          <h2 class="section-title"><i class="fas fa-comments"></i> 留言列表</h2>
          <div v-if="messages.length === 0" class="empty-state">
            <div class="empty-icon">📭</div>
            <p>暂无留言，快来第一个发言吧！</p>
          </div>
          <div v-else class="messages-grid">
            <MessageCard
              v-for="msg in messages"
              :key="msg.id"
              :message="msg"
              :editingId="editingId"
              @delete="deleteMessage"
              @edit="handleEdit"
              @save="saveEdit"
              @cancel="cancelEdit"
            />
          </div>

          <!-- 分页 -->
          <div v-if="totalPages > 1" class="pagination">
            <button
              class="btn btn-outline btn-sm"
              :disabled="page <= 1"
              @click="goToPage(page - 1)"
            >
              <i class="fas fa-chevron-left"></i> 上一页
            </button>
            <span class="page-info">第 {{ page }} / {{ totalPages }} 页</span>
            <button
              class="btn btn-outline btn-sm"
              :disabled="page >= totalPages"
              @click="goToPage(page + 1)"
            >
              下一页 <i class="fas fa-chevron-right"></i>
            </button>
          </div>
        </div>
      </div>
    </main>
    <Footer />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { authStore } from '../stores/auth'
import { getMessages, createMessage, deleteMessage as apiDeleteMessage, updateMessage as apiUpdateMessage } from '../api'
import Navbar from '../components/Navbar.vue'
import Footer from '../components/Footer.vue'
import MessageCard from '../components/MessageCard.vue'
import Alert from '../components/Alert.vue'

const route = useRoute()
const messages = ref([])
const content = ref('')
const submitting = ref(false)
const success = ref(false)
const error = ref(false)
const page = ref(1)
const totalPages = ref(1)
const PAGE_LIMIT = 10
const editingId = ref(null)
const editingContent = ref('')

const successMessage = computed(() => {
  return route.query.success === 'registered' ? '🎉 注册成功！欢迎加入我们！' : '✅ 操作成功！'
})

const errorMessage = computed(() => {
  const err = route.query.error
  if (err === 'empty') return '请输入留言内容'
  if (err === 'toolong') return '留言内容不能超过500字符'
  return '操作失败，请稍后重试'
})

onMounted(async () => {
  await loadMessages()
  if (route.query.success) {
    success.value = true
    setTimeout(() => success.value = false, 3000)
  }
  if (route.query.error) {
    error.value = true
    setTimeout(() => error.value = false, 3000)
  }
})

async function loadMessages() {
  try {
    const data = await getMessages(page.value, PAGE_LIMIT)
    messages.value = data.messages.map(msg => ({
      ...msg,
      isOwner: authStore.user && authStore.user.id === msg.user_id
    }))
    totalPages.value = data.totalPages || 1
  } catch (e) {
    console.error('加载留言失败', e)
  }
}

function goToPage(p) {
  page.value = p
  loadMessages()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function handleEdit(msg) {
  editingId.value = msg.id
  editingContent.value = msg.content
}

async function saveEdit(id) {
  if (!editingContent.value.trim()) return
  try {
    await apiUpdateMessage(id, editingContent.value.trim())
    editingId.value = null
    editingContent.value = ''
    await loadMessages()
  } catch (e) {
    alert('编辑失败，请稍后重试')
  }
}

function cancelEdit() {
  editingId.value = null
  editingContent.value = ''
}

async function submitMessage() {
  if (!content.value.trim()) return
  submitting.value = true
  try {
    await createMessage(content.value)
    content.value = ''
    await loadMessages()
    success.value = true
    setTimeout(() => success.value = false, 3000)
  } catch (e) {
    error.value = true
    setTimeout(() => error.value = false, 3000)
  } finally {
    submitting.value = false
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
</script>