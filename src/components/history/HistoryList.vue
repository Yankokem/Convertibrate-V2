<script setup lang="ts">
import type { HistoryEntry } from '../../shared/ipc'
import HistoryItem from './HistoryItem.vue'

defineProps<{
  items: HistoryEntry[]
}>()

const emit = defineEmits<{
  open: [string]
}>()
</script>

<template>
  <div class="history-list">
    <HistoryItem v-for="entry in items" :key="entry.id" :item="entry" @open="emit('open', $event)" />
    <p v-if="items.length === 0" class="empty">No runs yet.</p>
  </div>
</template>

<style scoped>
.history-list {
  display: grid;
  gap: 0.7rem;
}

.empty {
  margin: 0;
  color: var(--muted);
}
</style>
