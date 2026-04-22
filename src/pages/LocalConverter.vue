<script setup lang="ts">
import { computed, onMounted } from 'vue'
import DownloadButton from '../components/converter/DownloadButton.vue'
import ProgressBar from '../components/converter/ProgressBar.vue'
import { useDownload } from '../composables/useDownload'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'

const store = useAppStore()
const { hydrate, savePatch, pickOutputFolder } = useSettings()
const { busy, addLocalFiles, addLocalFolder, startRun, cancelRun, ensureEventSubscription } = useDownload()

const queue = computed(() => store.localQueue)

const runDisabled = computed(() => queue.value.length === 0 || !store.settings.output_dir)

const summaryText = computed(() => {
  const done = queue.value.filter((item) => item.status === 'Done').length
  const skipped = queue.value.filter((item) => item.status === 'Skipped').length
  const failed = queue.value.filter((item) => item.status === 'Failed').length
  const canceled = queue.value.filter((item) => item.status === 'Canceled').length
  return `Total: ${queue.value.length} | Done: ${done} | Skipped: ${skipped} | Failed: ${failed} | Canceled: ${canceled}`
})

const batchProgress = computed(() => {
  if (queue.value.length === 0) {
    return 0
  }
  const total = queue.value.reduce((sum, item) => sum + item.progress, 0)
  return total / queue.value.length
})

const selectOutput = async (): Promise<void> => {
  await pickOutputFolder('output_dir')
}

const updateOutputPath = async (value: string): Promise<void> => {
  await savePatch({ output_dir: value })
}

onMounted(async () => {
  ensureEventSubscription()
  await hydrate()
  store.setMode('local')
})
</script>

<template>
  <section class="converter-grid">
    <article class="card controls slim-card">
      <header class="row">
        <h3>File Converter</h3>
        <DownloadButton :busy="busy" :disabled="runDisabled" @start="startRun" @cancel="cancelRun" />
      </header>

      <div class="local-row">
        <button type="button" @click="addLocalFiles">Add Files</button>
        <button type="button" @click="addLocalFolder">Add Folder</button>
      </div>

      <label>
        <span>Output Folder</span>
        <div class="row-inline">
          <input
            :value="store.settings.output_dir"
            type="text"
            @change="updateOutputPath(($event.target as HTMLInputElement).value)"
          />
          <button type="button" @click="selectOutput">Browse</button>
        </div>
      </label>

      <p class="hint">
        Fallback profile and fallback toggle are available in Settings.
      </p>
    </article>

    <article class="card queue slim-card">
      <header class="row">
        <h3>Queue</h3>
        <button type="button" @click="store.clearQueue('local')">Clear</button>
      </header>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in queue"
              :key="item.jobId"
              :class="{ selected: store.localSelectedJobId === item.jobId }"
              @click="store.selectQueueItem(item.jobId, 'local')"
            >
              <td>{{ item.label }}</td>
              <td>{{ item.status }}</td>
              <td>
                <ProgressBar :value="item.progress" :label="item.detail || `${item.progress.toFixed(1)}%`" />
              </td>
              <td>
                <div class="row-actions">
                  <button type="button" @click.stop="store.moveQueueItemUp(item.jobId, 'local')">Up</button>
                  <button type="button" @click.stop="store.moveQueueItemDown(item.jobId, 'local')">Down</button>
                  <button type="button" @click.stop="store.removeQueueJob(item.jobId, 'local')">Remove</button>
                </div>
              </td>
            </tr>
            <tr v-if="queue.length === 0">
              <td colspan="4" class="muted">Queue is empty.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="summary">
        <p>{{ summaryText }}</p>
        <ProgressBar :value="batchProgress" label="Batch progress" />
      </div>
    </article>
  </section>
</template>

<style scoped>
.converter-grid {
  display: grid;
  grid-template-columns: minmax(320px, 0.95fr) minmax(420px, 1.2fr);
  gap: 0.8rem;
}

.slim-card {
  display: grid;
  gap: 0.55rem;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem;
}

h3 {
  margin: 0;
  font-size: 1rem;
}

.local-row {
  display: inline-flex;
  gap: 0.45rem;
}

.row-inline {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.4rem;
}

.table-wrap {
  overflow: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  text-align: left;
  border-bottom: 1px solid var(--line);
  padding: 0.45rem;
  vertical-align: top;
}

th {
  font-size: 0.82rem;
  color: var(--muted);
}

tr.selected {
  background: var(--hover);
}

.row-actions {
  display: inline-flex;
  gap: 0.25rem;
}

.summary p,
.hint,
.muted {
  margin: 0;
  color: var(--muted);
}

@media (max-width: 1120px) {
  .converter-grid {
    grid-template-columns: 1fr;
  }
}
</style>
