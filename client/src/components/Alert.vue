<template>
  <div v-if="visible" :class="['alert', `alert-${type}`, 'fade-in']">
    <strong>{{ icon }}</strong> {{ message }}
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

const icon = computed(() => {
  return props.type === 'success' ? '✅' : '❌'
})
</script>