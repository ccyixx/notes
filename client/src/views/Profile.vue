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
              <div class="profile-avatar" :style="{ background: getAvatarColor(profileUser?.username) }">{{ profileUser?.username?.charAt(0)?.toUpperCase() }}</div>
              <div class="profile-info">
                <h2 class="profile-name">{{ profileUser?.username }}</h2>
                <p class="profile-join-date">加入于 {{ formatDate(profileUser?.created_at) }}</p>
              </div>
            </div>

            <div class="profile-details">
              <router-link to="/" class="back-link" style="display:inline-flex;align-items:center;gap:6px;margin-bottom:16px;">
                <i class="fas fa-arrow-left"></i> 返回留言板首页
              </router-link>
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

          <!-- 密码修改 -->
          <div class="card fade-in" style="margin-top: 20px;">
            <h3 class="card-title">🔑 修改密码</h3>
            <Alert v-if="pwSuccess" type="success" message="✅ 密码修改成功！" />
            <Alert v-if="pwError" type="error" :message="pwErrorMsg" />
            <form @submit.prevent="handleChangePassword" class="profile-form">
              <div class="form-group">
                <label>当前密码</label>
                <input type="password" v-model="passwordForm.oldPassword" placeholder="输入当前密码" required>
              </div>
              <div class="form-group">
                <label>新密码</label>
                <input type="password" v-model="passwordForm.newPassword" placeholder="输入新密码（至少 6 位）" required minlength="6">
              </div>
              <div class="form-group">
                <label>确认新密码</label>
                <input type="password" v-model="passwordForm.confirmPassword" placeholder="再次输入新密码" required minlength="6">
              </div>
              <button type="submit" class="btn btn-primary" :disabled="pwSubmitting">
                {{ pwSubmitting ? '修改中...' : '修改密码' }}
              </button>
            </form>
          </div>

          <div class="card fade-in totp-card">
            <h3 class="card-title">🔒 两步验证 (TOTP)</h3>

            <!-- 未启用：显示开启按钮 -->
            <div v-if="!totpEnabled && !totpSetup" class="totp-status">
              <p class="totp-desc">当前未启用两步验证。启用后，每次登录在输入密码后还需输入手机验证器生成的 6 位动态码，可显著提升账号安全性。</p>
              <button class="btn btn-primary" @click="startSetup" :disabled="totpLoading">启用两步验证</button>
            </div>

            <!-- 绑定流程：展示二维码 + 密钥 + 验证码输入 -->
            <div v-if="totpSetup" class="totp-setup">
              <p class="totp-desc">1. 用手机验证器 App（如 Google Authenticator / 微软身份验证器）扫描下方二维码：</p>
              <div class="totp-qr">
                <img v-if="totpData.qrDataUrl" :src="totpData.qrDataUrl" alt="TOTP QR" />
              </div>
              <p class="totp-desc">2. 无法扫码？手动输入以下密钥（Base32）：</p>
              <div class="totp-secret">{{ totpData.secret }}</div>
              <p class="totp-desc">3. 输入验证器显示的 6 位动态码完成绑定：</p>
              <div class="totp-verify-row">
                <input
                  type="text"
                  v-model="totpCode"
                  placeholder="请输入 6 位验证码"
                  inputmode="numeric"
                  maxlength="6"
                  autocomplete="one-time-code"
                  :disabled="totpLoading"
                >
                <button class="btn btn-primary" @click="confirmEnable" :disabled="totpLoading || totpCode.length !== 6">确认绑定</button>
                <button class="btn btn-outline" @click="cancelSetup" :disabled="totpLoading">取消</button>
              </div>
            </div>

            <!-- 已启用：显示关闭/解绑按钮 -->
            <div v-if="totpEnabled" class="totp-status">
              <p class="totp-desc">✅ 已启用两步验证。登录时需输入手机验证器生成的动态码。</p>

              <!-- 管理员：显示原有关闭功能 -->
              <div v-if="isAdmin && !totpDisableMode" class="totp-disable-row">
                <button class="btn btn-outline" @click="totpDisableMode = true">关闭两步验证</button>
              </div>
              <div v-else-if="isAdmin && totpDisableMode" class="totp-disable-form">
                <p class="totp-desc">为防止账号被劫持后关闭两步验证，请输入账号密码确认：</p>
                <div class="totp-verify-row">
                  <input
                    type="password"
                    v-model="totpDisablePassword"
                    placeholder="请输入账号密码"
                    :disabled="totpLoading"
                  >
                  <button class="btn btn-danger" @click="confirmDisable" :disabled="totpLoading || !totpDisablePassword">确认关闭</button>
                  <button class="btn btn-outline" @click="cancelDisable" :disabled="totpLoading">取消</button>
                </div>
              </div>

              <!-- 普通用户：显示解绑申请按钮 -->
              <div v-if="!isAdmin && !showUnbindConfirm" class="totp-disable-row">
                <button class="btn btn-outline" @click="showUnbindConfirm = true" :disabled="totpLoading">解绑 TOTP</button>
              </div>

              <!-- 普通用户：解绑确认弹框 -->
              <div v-if="!isAdmin && showUnbindConfirm && !showUnbindReason" class="totp-unbind-confirm">
                <p class="totp-desc">解绑需联系管理员进行解绑。确定要提交解绑申请吗？</p>
                <div class="totp-verify-row">
                  <button class="btn btn-danger" @click="showUnbindReason = true" :disabled="totpLoading">确定解绑</button>
                  <button class="btn btn-outline" @click="cancelUnbind" :disabled="totpLoading">取消解绑</button>
                </div>
              </div>

              <!-- 普通用户：选择原因弹框 -->
              <div v-if="!isAdmin && showUnbindReason" class="totp-unbind-reason">
                <p class="totp-desc">请选择解绑的原因：</p>
                <div class="totp-reason-options">
                  <label v-for="opt in unbindReasons" :key="opt.value" class="reason-option">
                    <input type="radio" v-model="unbindReason" :value="opt.value" />
                    <span>{{ opt.label }}</span>
                  </label>
                </div>
                <div class="totp-verify-row">
                  <button class="btn btn-primary" @click="confirmUnbind" :disabled="totpLoading || !unbindReason">提交申请</button>
                  <button class="btn btn-outline" @click="cancelUnbind" :disabled="totpLoading">取消</button>
                </div>
              </div>
            </div>

            <Alert v-if="totpError" type="error" :message="totpError" />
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
import { getProfile, updateProfile as apiUpdateProfile, getTotpStatus, setupTotp, enableTotp, disableTotp, submitUnbindRequest, changePassword } from '../api'
import { authStore } from '../stores/auth'
import Navbar from '../components/Navbar.vue'
import Footer from '../components/Footer.vue'
import Alert from '../components/Alert.vue'

const route = useRoute()

const profileUser = ref(null)
const messages = ref([])
const email = ref('')
const success = ref(false)
const error = ref(false)

// TOTP 状态
const totpEnabled = ref(false)
const totpSetup = ref(false)        // 是否处于绑定流程
const totpData = ref({})            // { secret, otpauthUrl, qrDataUrl }
const totpCode = ref('')
const totpLoading = ref(false)
const totpError = ref('')
const totpDisableMode = ref(false)
const totpDisablePassword = ref('')

// 解绑申请状态
const isAdmin = ref(false)
const hasPendingRequest = ref(false)
const showUnbindConfirm = ref(false)
const showUnbindReason = ref(false)
const unbindReason = ref('')

// 密码修改
const passwordForm = ref({
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
})
const pwSuccess = ref(false)
const pwError = ref(false)
const pwErrorMsg = ref('')
const pwSubmitting = ref(false)
const unbindReasons = [
  { value: '换设备了', label: '换设备了' },
  { value: '忘记密码了', label: '忘记密码了' },
  { value: '不想使用TOTP了', label: '不想使用TOTP了' },
  { value: '其他原因', label: '其他原因' }
]

onMounted(async () => {
  isAdmin.value = authStore.isAdmin
  await loadProfile()
  await loadTotpStatus()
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

async function loadTotpStatus() {
  try {
    const data = await getTotpStatus()
    if (data.success) {
      totpEnabled.value = !!data.enabled
      hasPendingRequest.value = !!data.hasPendingRequest
    }
  } catch (e) {
    console.error('获取 TOTP 状态失败', e)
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

async function handleChangePassword() {
  pwError.value = false
  pwErrorMsg.value = ''

  if (!passwordForm.value.oldPassword) {
    pwError.value = true
    pwErrorMsg.value = '请输入当前密码'
    return
  }
  if (passwordForm.value.newPassword.length < 6) {
    pwError.value = true
    pwErrorMsg.value = '新密码至少 6 位'
    return
  }
  if (passwordForm.value.newPassword !== passwordForm.value.confirmPassword) {
    pwError.value = true
    pwErrorMsg.value = '两次输入的新密码不一致'
    return
  }

  pwSubmitting.value = true
  try {
    const data = await changePassword({
      oldPassword: passwordForm.value.oldPassword,
      newPassword: passwordForm.value.newPassword
    })
    if (data.success) {
      pwSuccess.value = true
      passwordForm.value = { oldPassword: '', newPassword: '', confirmPassword: '' }
      setTimeout(() => pwSuccess.value = false, 3000)
    } else {
      pwError.value = true
      pwErrorMsg.value = data.error === 'wrong_password' ? '当前密码错误' : (data.error || '修改失败')
    }
  } catch (e) {
    pwError.value = true
    pwErrorMsg.value = '网络请求失败，请稍后重试'
  } finally {
    pwSubmitting.value = false
  }
}

async function startSetup() {
  totpLoading.value = true
  totpError.value = ''
  try {
    const data = await setupTotp()
    if (data.success) {
      totpData.value = data
      totpSetup.value = true
      totpCode.value = ''
    } else {
      totpError.value = data.error || '生成密钥失败'
    }
  } catch (e) {
    totpError.value = '网络请求失败，请稍后重试'
  } finally {
    totpLoading.value = false
  }
}

function cancelSetup() {
  totpSetup.value = false
  totpData.value = {}
  totpCode.value = ''
  totpError.value = ''
}

async function confirmEnable() {
  if (totpCode.value.length !== 6) {
    totpError.value = '请输入 6 位验证码'
    return
  }
  totpLoading.value = true
  totpError.value = ''
  try {
    const data = await enableTotp(totpCode.value)
    if (data.success) {
      totpEnabled.value = true
      totpSetup.value = false
      totpData.value = {}
      totpCode.value = ''
    } else {
      totpError.value = data.error || '验证码错误'
      totpCode.value = ''
    }
  } catch (e) {
    totpError.value = '网络请求失败，请稍后重试'
  } finally {
    totpLoading.value = false
  }
}

function cancelDisable() {
  totpDisableMode.value = false
  totpDisablePassword.value = ''
  totpError.value = ''
}

async function confirmDisable() {
  totpLoading.value = true
  totpError.value = ''
  try {
    const data = await disableTotp(totpDisablePassword.value)
    if (data.success) {
      totpEnabled.value = false
      totpDisableMode.value = false
      totpDisablePassword.value = ''
    } else {
      totpError.value = data.error || '关闭失败'
    }
  } catch (e) {
    totpError.value = '网络请求失败，请稍后重试'
  } finally {
    totpLoading.value = false
  }
}

function cancelUnbind() {
  showUnbindConfirm.value = false
  showUnbindReason.value = false
  unbindReason.value = ''
  totpError.value = ''
}

async function confirmUnbind() {
  if (!unbindReason.value) return
  totpLoading.value = true
  totpError.value = ''
  try {
    const data = await submitUnbindRequest(unbindReason.value)
    if (data.success) {
      success.value = true
      hasPendingRequest.value = true
      showUnbindConfirm.value = false
      showUnbindReason.value = false
      unbindReason.value = ''
      setTimeout(() => success.value = false, 3000)
    } else {
      totpError.value = data.error || '提交失败'
    }
  } catch (e) {
    totpError.value = '网络请求失败，请稍后重试'
  } finally {
    totpLoading.value = false
  }
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('zh-CN')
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

<style scoped>
.totp-card {
  margin-top: 20px;
}
.totp-desc {
  color: #666;
  font-size: 14px;
  line-height: 1.6;
  margin: 8px 0;
}
.totp-qr {
  display: flex;
  justify-content: center;
  padding: 12px;
  background: #fff;
  border: 1px solid #eee;
  border-radius: 8px;
  margin: 12px 0;
}
.totp-qr img {
  width: 200px;
  height: 200px;
}
.totp-secret {
  font-family: 'Courier New', monospace;
  background: #f5f5f5;
  padding: 10px 12px;
  border-radius: 6px;
  word-break: break-all;
  font-size: 14px;
  letter-spacing: 1px;
}
.totp-verify-row {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}
.totp-verify-row input {
  flex: 1;
  min-width: 160px;
}
.totp-unbind-confirm {
  margin-top: 12px;
  padding: 12px;
  background: #fff3cd;
  border: 1px solid #ffc107;
  border-radius: 8px;
}
.totp-unbind-reason {
  margin-top: 12px;
  padding: 12px;
  background: #f8f9fa;
  border: 1px solid #dee2e6;
  border-radius: 8px;
}
.totp-reason-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 8px 0;
}
.reason-option {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 14px;
}
.reason-option input[type="radio"] {
  width: auto;
  margin: 0;
}
</style>