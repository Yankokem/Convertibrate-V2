<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'
import ProgressBar from '../components/converter/ProgressBar.vue'

const store = useAppStore()
const { hydrate, pickOutputFolder } = useSettings()

const selectedFiles = ref<string[]>([])
const busy = ref(false)
const progress = ref(0)
const statusDetail = ref('Ready')
const runId = ref('')

const targetFormat = ref<'JPEG' | 'PNG' | 'WEBP' | 'BMP'>('JPEG')
const quality = ref(85)

const selectFiles = async () => {
  const files = await window.api.pickLocalFiles([
    {
      name: 'Image Files',
      extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff'],
    },
  ])
  if (files.length > 0) {
    selectedFiles.value = [...selectedFiles.value, ...files.filter((f) => !selectedFiles.value.includes(f))]
  }
}

const clearFiles = () => {
  selectedFiles.value = []
}

const removeFile = (index: number) => {
  selectedFiles.value.splice(index, 1)
}

const selectOutput = async () => {
  await pickOutputFolder('output_dir')
}

const runDisabled = computed(() => selectedFiles.value.length === 0 || !store.settings.output_dir || busy.value)

const startConversion = async () => {
  if (runDisabled.value) return

  busy.value = true
  progress.value = 0
  statusDetail.value = 'Initializing ffmpeg...'
  runId.value = `img_conv_run_${Date.now()}`

  const stopEventWatcher = window.api.onConversionEvent((event) => {
    if (event.runId === runId.value) {
      if (event.kind === 'status') {
        progress.value = event.progress
        statusDetail.value = `${event.status}: ${event.detail}`
      } else if (event.kind === 'done') {
        progress.value = 100
        statusDetail.value = 'Complete!'
        busy.value = false
        stopEventWatcher()
        store.showToast('Images converted successfully!', 'success')
      }
    }
  })

  try {
    await window.api.startImageConversion({
      runId: runId.value,
      outputDir: store.settings.output_dir,
      files: selectedFiles.value,
      targetFormat: targetFormat.value,
      quality: quality.value,
      conflictPolicy: store.settings.conflict_policy,
    })
  } catch (err: any) {
    store.showToast(err.message || 'Failed to transcode images.', 'error')
    busy.value = false
    stopEventWatcher()
  }
}

const cancelConversion = async () => {
  if (!busy.value) return
  await window.api.cancelConversion(runId.value)
  busy.value = false
  statusDetail.value = 'Canceled'
  store.showToast('Transcoding canceled.', 'info')
}

onMounted(async () => {
  await hydrate()
})
</script>

<template>
  <section class="converter-grid">
    <!-- Config Column -->
    <article class="card controls slim-card">
      <header class="row">
        <h3>Image Transcode Options</h3>
        <button
          v-if="!busy"
          type="button"
          class="primary-btn"
          :disabled="runDisabled"
          @click="startConversion"
        >
          Transcode Images
        </button>
        <button v-else type="button" class="cancel-btn" @click="cancelConversion">
          Cancel
        </button>
      </header>

      <div class="local-row">
        <button type="button" :disabled="busy" @click="selectFiles">Add Files</button>
        <button type="button" :disabled="busy" @click="clearFiles">Clear Queue</button>
      </div>

      <div class="options-group">
        <label>
          <span>Target Extension</span>
          <select v-model="targetFormat" :disabled="busy">
            <option value="JPEG">JPEG (.jpg)</option>
            <option value="PNG">PNG (.png)</option>
            <option value="WEBP">WEBP (.webp)</option>
            <option value="BMP">BMP (.bmp)</option>
          </select>
        </label>

        <label v-if="targetFormat === 'JPEG' || targetFormat === 'WEBP'">
          <div class="quality-lbl">
            <span>Compression Quality</span>
            <strong class="quality-val">{{ quality }}%</strong>
          </div>
          <input
            v-model.number="quality"
            type="range"
            min="1"
            max="100"
            :disabled="busy"
            class="slider"
          />
        </label>
      </div>

      <label>
        <span>Output Folder</span>
        <div class="row-inline">
          <input :value="store.settings.output_dir" type="text" readonly />
          <button type="button" :disabled="busy" @click="selectOutput">Browse</button>
        </div>
      </label>

      <p class="hint">
        Transcoding utilizes the bundled `ffmpeg` executable. Batch operations run in sequence using optimized hardware scales.
      </p>
    </article>

    <!-- Queue Column -->
    <article class="card queue slim-card">
      <header class="row">
        <h3>Transcode Queue</h3>
        <span class="count-tag">{{ selectedFiles.length }} File(s)</span>
      </header>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Filename</th>
              <th v-if="!busy" style="text-align: right; width: 100px;">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(file, index) in selectedFiles" :key="file">
              <td class="filename-cell" :title="file">
                <span>{{ file.split('.').pop()?.toUpperCase() }}</span> {{ file.split(/[/\\]/).pop() }}
              </td>
              <td v-if="!busy">
                <div class="row-actions">
                  <button type="button" class="danger-btn" @click="removeFile(index)">Remove</button>
                </div>
              </td>
            </tr>
            <tr v-if="selectedFiles.length === 0">
              <td colspan="2" class="muted">Queue is empty. Select files using the configuration card.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="summary" v-if="busy || progress > 0">
        <p class="status-lbl">Status: {{ statusDetail }}</p>
        <ProgressBar :value="progress" :label="`${progress}%`" />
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
  align-content: start;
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

.options-group {
  display: grid;
  gap: 0.65rem;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 0.6rem 0;
}

.quality-lbl {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.quality-val {
  font-size: 0.85rem;
  color: var(--accent);
  font-family: 'Space Grotesk', monospace;
}

.slider {
  -webkit-appearance: none;
  width: 100%;
  height: 6px;
  border-radius: 4px;
  background: var(--panel-3);
  outline: none;
  cursor: pointer;
}

.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--accent);
  cursor: pointer;
  border: 2px solid var(--panel);
  box-shadow: 0 1px 3px rgba(0,0,0,0.3);
}

.row-inline {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.4rem;
}

.table-wrap {
  max-height: 380px;
  overflow-y: auto;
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
  vertical-align: middle;
}

th {
  font-size: 0.82rem;
  color: var(--muted);
}

.filename-cell {
  font-family: 'Space Grotesk', sans-serif;
  font-size: 0.88rem;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 280px;
}

.filename-cell span {
  font-size: 0.65rem;
  background: rgba(187, 107, 217, 0.15);
  color: #bb6bd9;
  border: 1px solid #bb6bd9;
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
  margin-right: 0.45rem;
  font-weight: bold;
}

.row-actions {
  display: flex;
  gap: 0.25rem;
  justify-content: flex-end;
}

.row-actions button {
  min-height: 1.6rem;
  font-size: 0.72rem;
  padding: 0.15rem 0.4rem;
}

.danger-btn:hover {
  background: #d64545;
  color: white;
  border-color: #d64545;
}

.primary-btn {
  background: var(--accent);
  color: var(--accent-ink-strong);
  font-weight: 600;
  border-color: var(--accent-strong);
}

.primary-btn:hover {
  background: var(--accent-strong);
}

.cancel-btn {
  background: #d64545;
  color: white;
  border-color: #b03a3a;
}

.cancel-btn:hover {
  background: #b03a3a;
}

.count-tag {
  font-size: 0.76rem;
  background: var(--panel-3);
  color: var(--ink);
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  border: 1px solid var(--line);
}

.summary {
  margin-top: 0.5rem;
  display: grid;
  gap: 0.35rem;
}

.status-lbl {
  margin: 0;
  font-size: 0.85rem;
  color: var(--muted);
}

.hint {
  margin: 0;
  color: var(--muted);
  font-size: 0.8rem;
  line-height: 1.4;
}

@media (max-width: 1120px) {
  .converter-grid {
    grid-template-columns: 1fr;
  }
}
</style>
