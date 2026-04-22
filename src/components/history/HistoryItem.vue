<script setup lang="ts">
import type { HistoryEntry } from '../../shared/ipc'

defineProps<{
  item: HistoryEntry
}>()

const emit = defineEmits<{
  open: [string]
}>()
</script>

<template>
  <article class="history-item">
    <header>
      <strong>{{ new Date(item.createdAt).toLocaleString() }}</strong>
      <span class="mode">{{ item.mode.toUpperCase() }}</span>
    </header>

    <p class="summary">
      Converted {{ item.summary.converted }} | Failed {{ item.summary.failed }} | Skipped {{ item.summary.skipped }} |
      Canceled {{ item.summary.canceled }}
    </p>

    <footer>
      <button type="button" @click="emit('open', item.outputDir)">Open Output</button>
      <small>{{ item.outputDir }}</small>
    </footer>
  </article>
</template>

<style scoped>
.history-item {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  padding: 0.8rem;
  display: grid;
  gap: 0.55rem;
}

header,
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.8rem;
}

.mode {
  color: var(--muted);
  font-size: 0.78rem;
}

.summary,
small {
  margin: 0;
  color: var(--muted);
}

small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
