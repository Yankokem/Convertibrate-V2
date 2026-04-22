<script setup lang="ts">
import { onMounted } from 'vue'
import HistoryList from '../components/history/HistoryList.vue'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'

const store = useAppStore()
const { hydrate, clearHistory } = useSettings()

onMounted(async () => {
  await hydrate()
})

const openOutput = async (pathValue: string): Promise<void> => {
  await window.api.openPath(pathValue)
}
</script>

<template>
  <section class="page-grid">
    <header class="card heading">
      <h3>Download History</h3>
      <button type="button" @click="clearHistory">Clear History</button>
    </header>

    <HistoryList :items="store.history" @open="openOutput" />
  </section>
</template>

<style scoped>
.page-grid {
  display: grid;
  gap: 0.8rem;
}

.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

h3 {
  margin: 0;
}
</style>
