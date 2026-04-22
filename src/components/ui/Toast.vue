<script setup lang="ts">
defineProps<{
  message: string
  kind: 'success' | 'error' | 'info'
}>()
</script>

<template>
  <transition name="toast">
    <div v-if="message" class="toast" :class="kind">
      {{ message }}
    </div>
  </transition>
</template>

<style scoped>
.toast {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 50;
  padding: 0.65rem 0.9rem;
  border-radius: 10px;
  color: #fff;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25);
}

.toast.info {
  background: #245a8f;
}

.toast.success {
  background: #0c7c59;
}

.toast.error {
  background: #b42318;
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
