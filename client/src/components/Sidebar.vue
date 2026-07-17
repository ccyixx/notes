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
      <router-link to="/" class="sidebar-link">
        <span>🏠 返回首页</span>
      </router-link>
    </nav>
  </aside>
</template>