<template>
  <div v-if="visible" :class="['alert', `alert-${type}`, 'fade-in']">
    <strong><i :class="iconClass"></i></strong> {{ message }}
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  type: {
    type: String,
    default: 'success'
  },
  message: {
    type: String,
    required: true
  },
  visible: {
    type: Boolean,
    default: true
  }
})

const iconClass = computed(() => {
  return props.type === 'success' ? 'fas fa-check-circle' : 'fas fa-exclamation-circle'
})
</script>