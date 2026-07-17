<template>
  <div class="message-card fade-in" :data-id="message.id">
    <div class="message-header">
      <div class="author-info">
        <div class="avatar">{{ message.username?.charAt(0)?.toUpperCase() }}</div>
        <div class="author-details">
          <span class="author-name">{{ message.username }}</span>
          <span class="message-time">{{ formatDate(message.created_at) }}</span>
        </div>
      </div>
      <button v-if="isOwner" class="delete-btn" @click="handleDelete" title="删除留言">
        🗑️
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
</script>