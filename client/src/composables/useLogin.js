import { ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { authStore } from '../stores/auth'
import { verifyLoginTotp } from '../api'

export function useLogin(options = {}) {
  const router = useRouter()
  const fallbackRoute = options.fallbackRoute || '/'

  const loading = ref(false)
  const errorMsg = ref('')
  const lockMsg = ref('')
  const lockRemaining = ref(0)
  let lockTimer = null

  // 两步验证相关
  const requireTotp = ref(false)
  const totpCode = ref('')

  function startLockCountdown(seconds) {
    lockRemaining.value = seconds
    lockMsg.value = `账号已被锁定，请 ${seconds} 秒后重试`
    if (lockTimer) clearInterval(lockTimer)
    lockTimer = setInterval(() => {
      lockRemaining.value--
      if (lockRemaining.value <= 0) {
        clearInterval(lockTimer)
        lockTimer = null
        lockMsg.value = ''
        errorMsg.value = ''
      } else {
        lockMsg.value = `账号已被锁定，请 ${lockRemaining.value} 秒后重试`
      }
    }, 1000)
  }

  onUnmounted(() => {
    if (lockTimer) clearInterval(lockTimer)
  })

  async function handleTotpVerify() {
    if (lockRemaining.value > 0) return
    if (!totpCode.value || totpCode.value.length !== 6) {
      errorMsg.value = '请输入 6 位验证码'
      return
    }
    loading.value = true
    errorMsg.value = ''
    try {
      const data = await verifyLoginTotp(totpCode.value)
      if (data.success) {
        await authStore.checkAuth()
        requireTotp.value = false
        totpCode.value = ''
        router.push(data.redirectUrl || '/')
      } else {
        errorMsg.value = data.error || '验证码错误'
        totpCode.value = ''
        if (data.locked && data.remainingSeconds > 0) {
          startLockCountdown(data.remainingSeconds)
          errorMsg.value = ''
        }
      }
    } catch (e) {
      errorMsg.value = '网络请求失败，请稍后重试'
    } finally {
      loading.value = false
    }
  }

  function resetTotp() {
    requireTotp.value = false
    totpCode.value = ''
    errorMsg.value = ''
    lockMsg.value = ''
  }

  return {
    loading,
    errorMsg,
    lockMsg,
    lockRemaining,
    requireTotp,
    totpCode,
    startLockCountdown,
    handleTotpVerify,
    resetTotp
  }
}