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

const margins = ref<'Normal' | 'Narrow' | 'None'>('Normal')

const selectFiles = async () => {
  const files = await window.api.pickLocalFiles([
    {
      name: 'Word Documents',
      extensions: ['docx'],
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
  statusDetail.value = 'Initiating DOCX parser...'
  runId.value = `word_pdf_run_${Date.now()}`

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
        store.showToast('Word documents compiled to PDF!', 'success')
      }
    }
  })

  try {
    await window.api.startWordToPdfConversion({
      runId: runId.value,
      outputDir: store.settings.output_dir,
      files: selectedFiles.value,
      margins: margins.value,
      conflictPolicy: store.settings.conflict_policy,
    })
  } catch (err: any) {
    store.showToast(err.message || 'Failed to convert Word documents.', 'error')
    busy.value = false
    stopEventWatcher()
  }
}

const cancelConversion = async () => {
  if (!busy.value) return
  await window.api.cancelConversion(runId.value)
  busy.value = false
  statusDetail.value = 'Canceled'
  store.showToast('Conversion canceled.', 'info')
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
        <h3>Word to PDF Options</h3>
        <button
          v-if="!busy"
          type="button"
          class="primary-btn"
          :disabled="runDisabled"
          @click="startConversion"
        >
          Convert DOCX
        </button>
        <button v-else type="button" class="cancel-btn" @click="cancelConversion">
          Cancel
        </button>
      </header>

      <div class="local-row">
        <button type="button" :disabled="busy" @click="selectFiles">Add Documents</button>
        <button type="button" :disabled="busy" @click="clearFiles">Clear Queue</button>
      </div>

      <div class="options-group">
        <label>
          <span>Page Margins</span>
          <select v-model="margins" :disabled="busy">
            <option value="Normal">Normal Margins (1.0 inch / 72pt)</option>
            <option value="Narrow">Narrow Margins (0.5 inch / 36pt)</option>
            <option value="None">Border-Free (0 Margins)</option>
          </select>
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
        Offscreen Chromium engines render Word structures including images, bold/italics, lists, and tabular formatting directly into standard vector formats.
      </p>
    </article>

    <!-- Queue Column -->
    <article class="card queue slim-card">
      <header class="row">
        <h3>Conversion Queue</h3>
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
                <span>DOCX</span> {{ file.split(/[/\\]/).pop() }}
              </td>
              <td v-if="!busy">
                <div class="row-actions">
                  <button type="button" class="danger-btn" @click="removeFile(index)">Remove</button>
                </div>
              </td>
            </tr>
            <tr v-if="selectedFiles.length === 0">
              <td colspan="2" class="muted">No files in queue. Click Add Documents on the left side to get started.</td>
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
  background: rgba(44, 165, 141, 0.15);
  color: var(--accent);
  border: 1px solid var(--accent);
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
