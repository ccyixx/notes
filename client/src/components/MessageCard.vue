<template>
  <div class="message-card fade-in" :data-id="message.id">
    <div class="message-header">
      <div class="author-info">
        <div class="avatar" :style="{ background: getAvatarColor(message.username) }">{{ message.username?.charAt(0)?.toUpperCase() }}</div>
        <div class="author-details">
          <span class="author-name">{{ message.username }}</span>
          <span class="message-time"><i class="fas fa-clock"></i> {{ formatDate(message.created_at) }}</span>
        </div>
      </div>
      <button v-if="isOwner" class="delete-btn" @click="handleDelete" title="删除留言">
        <i class="fas fa-trash-alt"></i>
      </button>
    </div>
    <div class="message-content">{{ message.content }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { authStore } from '../stores/auth'

const props = defineProps({
  message: {
    type: Object,
    required: true
  }
})

const emit = defineEmits(['delete'])

const isOwner = computed(() => {
  return authStore.user && authStore.user.id === props.message.user_id
})

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleString('zh-CN')
}

function handleDelete() {
  emit('delete', props.message.id)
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