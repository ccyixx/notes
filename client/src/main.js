import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { authStore } from './stores/auth'
import './assets/style.css'

const app = createApp(App)

// 初始化认证状态
authStore.checkAuth()

app.use(router)
app.mount('#app')