<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import DownloadButton from '../components/converter/DownloadButton.vue'
import FormatSelector from '../components/converter/FormatSelector.vue'
import ProgressBar from '../components/converter/ProgressBar.vue'
import UrlInput from '../components/converter/UrlInput.vue'
import { useDownload } from '../composables/useDownload'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'

const store = useAppStore()
const { hydrate, savePatch, pickOutputFolder } = useSettings()
const { busy, addYoutubeUrl, startRun, cancelRun, ensureEventSubscription } = useDownload()

const youtubeUrl = ref('')
const queue = computed(() => store.youtubeQueue)

const runDisabled = computed(() => queue.value.length === 0 || !store.settings.youtube_output_dir)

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

const addUrl = async (): Promise<void> => {
  await addYoutubeUrl(youtubeUrl.value)
  youtubeUrl.value = ''
}

const updateYoutubeFormat = async (value: 'MP3' | 'MP4'): Promise<void> => {
  store.setYoutubeFormat(value)
  await savePatch({ youtube_format: value })
}

const selectOutput = async (): Promise<void> => {
  await pickOutputFolder('youtube_output_dir')
}

const updateOutputPath = async (value: string): Promise<void> => {
  await savePatch({ youtube_output_dir: value })
}

onMounted(async () => {
  ensureEventSubscription()
  await hydrate()
  store.setMode('youtube')
})
</script>

<template>
  <section class="converter-grid">
    <article class="card controls slim-card">
      <header class="row">
        <h3>YouTube Converter</h3>
        <DownloadButton :busy="busy" :disabled="runDisabled" @start="startRun" @cancel="cancelRun" />
      </header>

      <UrlInput v-model="youtubeUrl" :disabled="busy" @add="addUrl" />

      <div class="format-row">
        <FormatSelector
          :model-value="store.settings.youtube_format"
          :disabled="busy"
          @update:model-value="updateYoutubeFormat"
        />
      </div>

      <label>
        <span>Output Folder</span>
        <div class="row-inline">
          <input
            :value="store.settings.youtube_output_dir"
            type="text"
            @change="updateOutputPath(($event.target as HTMLInputElement).value)"
          />
          <button type="button" @click="selectOutput">Browse</button>
        </div>
      </label>
    </article>

    <article class="card queue slim-card">
      <header class="row">
        <h3>Queue</h3>
        <button type="button" @click="store.clearQueue('youtube')">Clear</button>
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
              :class="{ selected: store.youtubeSelectedJobId === item.jobId }"
              @click="store.selectQueueItem(item.jobId, 'youtube')"
            >
              <td>{{ item.label }}</td>
              <td>{{ item.status }}</td>
              <td>
                <ProgressBar :value="item.progress" :label="item.detail || `${item.progress.toFixed(1)}%`" />
              </td>
              <td>
                <div class="row-actions">
                  <button type="button" @click.stop="store.moveQueueItemUp(item.jobId, 'youtube')">Up</button>
                  <button type="button" @click.stop="store.moveQueueItemDown(item.jobId, 'youtube')">Down</button>
                  <button type="button" @click.stop="store.removeQueueJob(item.jobId, 'youtube')">Remove</button>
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

.format-row {
  width: fit-content;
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
