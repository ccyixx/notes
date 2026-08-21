import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { authStore } from './stores/auth'
import './assets/style.css'

const app = createApp(App)

// 全局错误处理
app.config.errorHandler = (err, instance, info) => {
  console.error('Vue 全局错误:', err, info)
  // 可在此处添加错误上报逻辑
}

if (import.meta.env.DEV) {
  app.config.warnHandler = (msg, instance, trace) => {
    console.warn(`Vue 警告: ${msg}`, trace)
  }
}

// 初始化认证状态
authStore.checkAuth()

app.use(router)
app.mount('#app')