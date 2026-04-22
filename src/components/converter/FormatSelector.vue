<script setup lang="ts">
import type { YoutubeFormat } from '../../shared/ipc'

defineProps<{
  modelValue: YoutubeFormat
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [YoutubeFormat]
}>()
</script>

<template>
  <label class="field compact">
    <span>Format</span>
    <select
      :value="modelValue"
      :disabled="disabled"
      @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value as YoutubeFormat)"
    >
      <option value="MP3">MP3</option>
      <option value="MP4">MP4</option>
    </select>
  </label>
</template>

<style scoped>
.field {
  display: grid;
  gap: 0.35rem;
}

.compact {
  width: fit-content;
  grid-template-columns: auto auto;
  align-items: center;
  gap: 0.45rem;
}

.compact select {
  min-width: 6.25rem;
  padding: 0.24rem 0.5rem;
}

span {
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}
</style>
