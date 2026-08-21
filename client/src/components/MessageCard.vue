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
      <div class="message-actions" v-if="isOwner">
        <button class="action-btn edit-btn" @click="handleEdit" title="编辑留言">
          <i class="fas fa-pen"></i>
        </button>
        <button class="action-btn delete-btn" @click="handleDelete" title="删除留言">
          <i class="fas fa-trash-alt"></i>
        </button>
      </div>
    </div>
    <div v-if="isEditing" class="message-edit">
      <textarea
        v-model="editContent"
        maxlength="500"
        class="edit-textarea"
      ></textarea>
      <div class="edit-actions">
        <span class="char-count">{{ editContent.length }}/500</span>
        <div class="edit-buttons">
          <button class="btn btn-primary btn-sm" @click="handleSave">保存</button>
          <button class="btn btn-outline btn-sm" @click="handleCancel">取消</button>
        </div>
      </div>
    </div>
    <div v-else class="message-content">{{ message.content }}</div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { authStore } from '../stores/auth'

const props = defineProps({
  message: {
    type: Object,
    required: true
  },
  editingId: {
    type: [Number, String],
    default: null
  }
})

const emit = defineEmits(['delete', 'edit', 'save', 'cancel'])

const isOwner = computed(() => {
  return authStore.user && authStore.user.id === props.message.user_id
})

const isEditing = computed(() => {
  return props.editingId !== null && props.editingId === props.message.id
})

const editContent = ref(props.message.content)

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleString('zh-CN')
}

function handleEdit() {
  editContent.value = props.message.content
  emit('edit', props.message)
}

function handleSave() {
  if (!editContent.value.trim()) return
  emit('save', props.message.id, editContent.value.trim())
}

function handleCancel() {
  emit('cancel')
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

<style scoped>
.message-edit {
  padding: 12px;
  background: #f8f9fa;
  border-radius: 8px;
  margin-top: 8px;
}
.edit-textarea {
  width: 100%;
  min-height: 80px;
  padding: 10px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 14px;
  resize: vertical;
}
.edit-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
}
.edit-buttons {
  display: flex;
  gap: 6px;
}
.message-actions {
  display: flex;
  gap: 6px;
}
.action-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 14px;
  transition: background 0.2s;
}
.action-btn:hover {
  background: #f0f0f0;
}
.edit-btn {
  color: #4a90d9;
}
.edit-btn:hover {
  background: #e8f0fe;
}
</style>