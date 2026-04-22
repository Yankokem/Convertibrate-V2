<script setup lang="ts">
defineProps<{
  busy: boolean
  disabled: boolean
}>()

const emit = defineEmits<{
  start: []
  cancel: []
}>()
</script>

<template>
  <div class="actions">
    <button type="button" class="accent" :disabled="disabled || busy" @click="emit('start')">Start</button>
    <button type="button" :disabled="!busy" @click="emit('cancel')">Cancel</button>
  </div>
</template>

<style scoped>
.actions {
  display: flex;
  gap: 0.55rem;
}

.accent {
  background: var(--accent);
  color: var(--accent-ink-strong);
}
</style>
