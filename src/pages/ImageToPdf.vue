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

const pageSize = ref<'A4' | 'Letter' | 'Fit'>('A4')
const orientation = ref<'Auto' | 'Portrait' | 'Landscape'>('Auto')
const merge = ref(true)

const selectFiles = async () => {
  const files = await window.api.pickLocalFiles([
    {
      name: 'Image Files',
      extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'],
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

const moveUp = (index: number) => {
  if (index <= 0) return
  const temp = selectedFiles.value[index]
  selectedFiles.value[index] = selectedFiles.value[index - 1]
  selectedFiles.value[index - 1] = temp
}

const moveDown = (index: number) => {
  if (index >= selectedFiles.value.length - 1) return
  const temp = selectedFiles.value[index]
  selectedFiles.value[index] = selectedFiles.value[index + 1]
  selectedFiles.value[index + 1] = temp
}

const selectOutput = async () => {
  await pickOutputFolder('output_dir')
}

const runDisabled = computed(() => selectedFiles.value.length === 0 || !store.settings.output_dir || busy.value)

const startConversion = async () => {
  if (runDisabled.value) return

  busy.value = true
  progress.value = 0
  statusDetail.value = 'Starting compile...'
  runId.value = `img_pdf_run_${Date.now()}`

  // Subscribe to progress events
  const stopEventWatcher = window.api.onConversionEvent((event) => {
    if (event.runId === runId.value) {
      if (event.kind === 'status') {
        progress.value = event.progress
        statusDetail.value = event.detail
      } else if (event.kind === 'done') {
        progress.value = 100
        statusDetail.value = 'Complete!'
        busy.value = false
        stopEventWatcher()
        store.showToast('Image to PDF compilation complete!', 'success')
      }
    }
  })

  try {
    await window.api.startImageToPdfConversion({
      runId: runId.value,
      outputDir: store.settings.output_dir,
      files: selectedFiles.value,
      pageSize: pageSize.value,
      orientation: orientation.value,
      merge: merge.value,
      conflictPolicy: store.settings.conflict_policy,
    })
  } catch (err: any) {
    store.showToast(err.message || 'Failed to start compilation.', 'error')
    busy.value = false
    stopEventWatcher()
  }
}

const cancelConversion = async () => {
  if (!busy.value) return
  await window.api.cancelConversion(runId.value)
  busy.value = false
  statusDetail.value = 'Canceled'
  store.showToast('Compilation canceled.', 'info')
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
        <h3>Image to PDF Options</h3>
        <button
          v-if="!busy"
          type="button"
          class="primary-btn"
          :disabled="runDisabled"
          @click="startConversion"
        >
          Convert to PDF
        </button>
        <button v-else type="button" class="cancel-btn" @click="cancelConversion">
          Cancel
        </button>
      </header>

      <div class="local-row">
        <button type="button" :disabled="busy" @click="selectFiles">Add Images</button>
        <button type="button" :disabled="busy" @click="clearFiles">Clear Queue</button>
      </div>

      <div class="options-group">
        <label>
          <span>Page Size</span>
          <select v-model="pageSize" :disabled="busy">
            <option value="A4">A4 Standard (Vector scaled)</option>
            <option value="Letter">US Letter Standard</option>
            <option value="Fit">Fit Page to Image (Natural pixels)</option>
          </select>
        </label>

        <label v-if="pageSize !== 'Fit'">
          <span>Orientation</span>
          <select v-model="orientation" :disabled="busy">
            <option value="Auto">Auto Detect (Match image)</option>
            <option value="Portrait">Portrait</option>
            <option value="Landscape">Landscape</option>
          </select>
        </label>

        <label class="checkbox-label">
          <input v-model="merge" type="checkbox" :disabled="busy" />
          <span>Merge images into a single PDF document</span>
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
        Merging consolidates pages ordered as listed in the queue on the right.
      </p>
    </article>

    <!-- Queue Column -->
    <article class="card queue slim-card">
      <header class="row">
        <h3>Selected Images</h3>
        <span class="count-tag">{{ selectedFiles.length }} File(s)</span>
      </header>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Filename</th>
              <th v-if="!busy" style="text-align: right; width: 150px;">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(file, index) in selectedFiles" :key="file">
              <td class="filename-cell" :title="file">
                <span>{{ index + 1 }}.</span> {{ file.split(/[/\\]/).pop() }}
              </td>
              <td v-if="!busy">
                <div class="row-actions">
                  <button type="button" :disabled="index === 0" @click="moveUp(index)">Up</button>
                  <button type="button" :disabled="index === selectedFiles.length - 1" @click="moveDown(index)">Down</button>
                  <button type="button" class="danger-btn" @click="removeFile(index)">Remove</button>
                </div>
              </td>
            </tr>
            <tr v-if="selectedFiles.length === 0">
              <td colspan="2" class="muted">No files selected. Add images using the configuration column.</td>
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
  gap: 0.6rem;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 0.6rem 0;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
  padding: 0.2rem 0;
}

.checkbox-label > span {
  font-size: 0.85rem;
  color: var(--ink);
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
  max-width: 250px;
}

.filename-cell span {
  color: var(--accent);
  font-weight: bold;
  margin-right: 0.25rem;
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
