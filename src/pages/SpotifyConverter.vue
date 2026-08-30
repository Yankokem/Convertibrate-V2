<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import DownloadButton from '../components/converter/DownloadButton.vue'
import ProgressBar from '../components/converter/ProgressBar.vue'
import { useDownload } from '../composables/useDownload'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'

const store = useAppStore()
const { hydrate, savePatch, pickOutputFolder } = useSettings()
const { busy, addSpotifyUrl, startRun, cancelRun, ensureEventSubscription } = useDownload()

const spotifyUrl = ref('')
const batchInput = ref('')
const extracting = ref(false)

const queue = computed(() => store.spotifyQueue)
const runDisabled = computed(() => queue.value.length === 0 || !(store.settings.youtube_output_dir || store.settings.output_dir))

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

const extractTracks = async (): Promise<void> => {
  if (!spotifyUrl.value.trim()) {
    store.showToast('Please enter a Spotify track, playlist, or album link.', 'error')
    return
  }
  extracting.value = true
  try {
    await addSpotifyUrl(spotifyUrl.value)
    spotifyUrl.value = ''
  } finally {
    extracting.value = false
  }
}

const addBatchTracks = (): void => {
  const lines = batchInput.value
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)

  if (lines.length === 0) {
    store.showToast('Please enter at least one track title.', 'error')
    return
  }

  const jobs = lines.map((line, idx) => {
    const query = `ytsearch:"${line}"`
    let artist = 'Search'
    let title = line
    const dashIdx = line.indexOf('-')
    if (dashIdx > 0) {
      artist = line.slice(0, dashIdx).trim()
      title = line.slice(dashIdx + 1).trim()
    }
    
    return {
      jobId: `sp_batch_${Date.now()}_${idx}`,
      title,
      artist,
      album: 'Search Batch',
      duration: 0,
      coverUrl: '',
      sourceUrl: query,
      targetExtension: '.mp3' as const,
      label: `${artist} - ${title} [MP3]`
    }
  })

  const count = store.addSpotifyJobs(jobs)
  if (count > 0) {
    store.showToast(`Added ${count} track(s) from batch list.`, 'success')
    batchInput.value = ''
  } else {
    store.showToast('No new tracks added.', 'info')
  }
}

const selectOutput = async (): Promise<void> => {
  await pickOutputFolder('youtube_output_dir')
}

const updateOutputPath = async (value: string): Promise<void> => {
  await savePatch({ youtube_output_dir: value })
}

const formatDuration = (sec: number): string => {
  if (!sec) return '--:--'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

onMounted(async () => {
  ensureEventSubscription()
  await hydrate()
  store.setMode('spotify')
  if (!store.settings.youtube_output_dir && store.settings.output_dir) {
    await savePatch({ youtube_output_dir: store.settings.output_dir })
  }
})
</script>

<template>
  <section class="converter-grid">
    <div class="sidebar-controls">
      <!-- Main Controller Panel -->
      <article class="card controls slim-card spotify-theme">
        <header class="row">
          <h3>Spotify Converter</h3>
          <DownloadButton :busy="busy" :disabled="runDisabled" @start="startRun" @cancel="cancelRun" />
        </header>

        <div class="url-input-wrap">
          <input
            v-model="spotifyUrl"
            type="text"
            placeholder="Paste Spotify track, playlist, or album link..."
            :disabled="busy || extracting"
            @keyup.enter="extractTracks"
          />
          <button type="button" class="spotify-btn" :disabled="busy || extracting" @click="extractTracks">
            {{ extracting ? 'Parsing...' : 'Add Link' }}
          </button>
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

      <!-- Batch Search Panel -->
      <article class="card controls slim-card batch-panel">
        <h3>Batch Query Downloader</h3>
        <p class="meta">Paste song titles or "Artist - Track" (one per line) to download without Spotify links.</p>
        <textarea
          v-model="batchInput"
          placeholder="Ed Sheeran - Shape of You&#10;The Beatles - Yesterday&#10;Coldplay - Yellow"
          rows="4"
          :disabled="busy"
        ></textarea>
        <button type="button" class="secondary-btn" :disabled="busy || !batchInput.trim()" @click="addBatchTracks">
          Add Batch Tracks
        </button>
      </article>

      <!-- Info Box -->
      <article class="card info-box">
        <div class="info-icon">🎵</div>
        <div class="info-content">
          <h4>Smart Album Art & Tags</h4>
          <p>
            Playlists and albums are automatically extracted with their individual song album covers and metadata embedded directly into your downloads.
          </p>
        </div>
      </article>
    </div>

    <!-- Right Side Queue View -->
    <article class="card queue slim-card spotify-theme">
      <header class="row">
        <h3>Queue</h3>
        <button type="button" class="clear-btn" @click="store.clearQueue('spotify')">Clear Queue</button>
      </header>

      <div class="queue-list">
        <div
          v-for="item in queue"
          :key="item.jobId"
          class="queue-item"
          :class="{ selected: store.spotifySelectedJobId === item.jobId }"
          @click="store.selectQueueItem(item.jobId, 'spotify')"
        >
          <!-- Album Artwork -->
          <div class="album-cover">
            <img v-if="item.coverUrl" :src="item.coverUrl" alt="Cover" />
            <span v-else class="art-fallback">🎵</span>
          </div>

          <!-- Metadata -->
          <div class="meta-wrap">
            <h4 class="track-title" :title="item.title">{{ item.title || item.label }}</h4>
            <p class="track-artist">{{ item.artist || 'Unknown Artist' }}</p>
            <p class="track-album" v-if="item.album">{{ item.album }}</p>
          </div>

          <!-- Duration & Status Badge -->
          <div class="status-wrap">
            <span class="duration">{{ formatDuration(item.duration || 0) }}</span>
            <span class="badge" :class="item.status.toLowerCase()">{{ item.status }}</span>
          </div>

          <!-- Progress and Actions -->
          <div class="progress-and-actions" @click.stop>
            <ProgressBar :value="item.progress" :label="item.detail || `${item.progress.toFixed(0)}%`" />
            <div class="row-actions">
              <button type="button" class="icon-btn" @click="store.moveQueueItemUp(item.jobId, 'spotify')" title="Move Up">▲</button>
              <button type="button" class="icon-btn" @click="store.moveQueueItemDown(item.jobId, 'spotify')" title="Move Down">▼</button>
              <button type="button" class="icon-btn remove" @click="store.removeQueueJob(item.jobId, 'spotify')" title="Remove">✕</button>
            </div>
          </div>
        </div>
        <div v-if="queue.length === 0" class="empty-state">
          <span class="empty-icon">🎵</span>
          <p>Your Spotify queue is empty.</p>
          <p class="meta">Paste links or enter search queries to get started.</p>
        </div>
      </div>

      <div class="summary">
        <div class="summary-meta">
          <p>{{ summaryText }}</p>
          <span class="format-badge">MP3 / 320kbps</span>
        </div>
        <ProgressBar :value="batchProgress" label="Batch Progress" />
      </div>
    </article>
  </section>
</template>

<style scoped>
.converter-grid {
  display: grid;
  grid-template-columns: minmax(320px, 0.9fr) minmax(420px, 1.3fr);
  gap: 0.8rem;
  height: 100%;
}

.sidebar-controls {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.slim-card {
  display: grid;
  gap: 0.55rem;
  background: color-mix(in srgb, var(--panel) 95%, transparent);
  border: 1px solid var(--line);
}

.spotify-theme {
  border-left: 3px solid #1db954;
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

.url-input-wrap {
  display: flex;
  gap: 0.4rem;
}

.url-input-wrap input {
  flex: 1;
  background: var(--panel-2);
  border: 1px solid var(--line);
  color: var(--ink);
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  font-size: 0.85rem;
}

.url-input-wrap input:focus {
  border-color: #1db954;
  outline: none;
  box-shadow: 0 0 5px rgba(29, 185, 84, 0.2);
}

.spotify-btn {
  background: #1db954;
  color: #fff;
  border: none;
  padding: 0.45rem 0.85rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  font-size: 0.85rem;
  transition: background 0.2s ease;
}

.spotify-btn:hover:not(:disabled) {
  background: #1ed760;
}

.spotify-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.row-inline {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.4rem;
}

.batch-panel textarea {
  width: 100%;
  background: var(--panel-2);
  border: 1px solid var(--line);
  color: var(--ink);
  padding: 0.5rem;
  border-radius: 8px;
  font-size: 0.8rem;
  resize: vertical;
  font-family: monospace;
}

.batch-panel textarea:focus {
  border-color: #1db954;
  outline: none;
}

.secondary-btn {
  background: var(--panel-2);
  border: 1px solid var(--line);
  color: var(--ink);
  padding: 0.4rem;
  border-radius: 8px;
  font-size: 0.82rem;
  cursor: pointer;
  font-weight: 600;
  transition: all 0.2s ease;
}

.secondary-btn:hover:not(:disabled) {
  border-color: #1db954;
  color: #1db954;
  background: rgba(29, 185, 84, 0.05);
}

.info-box {
  display: flex;
  gap: 0.65rem;
  padding: 0.65rem 0.8rem;
  background: rgba(29, 185, 84, 0.06);
  border: 1px dashed rgba(29, 185, 84, 0.3);
  border-radius: 12px;
}

.info-icon {
  font-size: 1.2rem;
}

.info-content h4 {
  margin: 0 0 0.15rem 0;
  font-size: 0.82rem;
  color: #1db954;
}

.info-content p {
  margin: 0;
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.35;
}

.clear-btn {
  background: transparent;
  border: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.78rem;
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.clear-btn:hover {
  color: #ff6b6b;
  border-color: #ff6b6b;
  background: rgba(255, 107, 107, 0.05);
}

.queue-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  overflow-y: auto;
  max-height: calc(100vh - 290px);
  padding-right: 0.2rem;
}

.queue-item {
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 0.7rem;
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 0.5rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

.queue-item:hover {
  border-color: #1db954;
  background: color-mix(in srgb, var(--hover) 40%, var(--panel-2));
}

.queue-item.selected {
  border-color: #1db954;
  background: var(--hover);
  box-shadow: 0 0 8px rgba(29, 185, 84, 0.1);
}

.album-cover {
  width: 44px;
  height: 44px;
  background: var(--panel);
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
}

.album-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.art-fallback {
  font-size: 1.2rem;
}

.meta-wrap {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.05rem;
  min-width: 0;
}

.track-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.track-artist {
  margin: 0;
  font-size: 0.72rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.track-album {
  margin: 0;
  font-size: 0.65rem;
  color: color-mix(in srgb, var(--muted) 75%, transparent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 0.2rem;
}

.duration {
  font-size: 0.72rem;
  color: var(--muted);
  font-family: monospace;
}

.badge {
  font-size: 0.6rem;
  font-weight: 700;
  text-transform: uppercase;
  padding: 0.08rem 0.35rem;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--line);
  color: var(--muted);
}

.badge.converting {
  background: rgba(29, 185, 84, 0.15);
  border-color: #1db954;
  color: #1db954;
}

.badge.done {
  background: rgba(46, 204, 113, 0.15);
  border-color: #2ecc71;
  color: #2ecc71;
}

.badge.failed {
  background: rgba(231, 76, 60, 0.15);
  border-color: #e74c3c;
  color: #e74c3c;
}

.badge.canceled {
  background: rgba(241, 196, 15, 0.15);
  border-color: #f1c40f;
  color: #f1c40f;
}

.badge.skipped {
  background: rgba(149, 165, 166, 0.15);
  border-color: #95a5a6;
  color: #95a5a6;
}

.progress-and-actions {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  border-top: 1px solid var(--line);
  margin-top: 0.25rem;
  padding-top: 0.35rem;
}

.row-actions {
  display: flex;
  gap: 0.2rem;
}

.icon-btn {
  background: var(--panel);
  border: 1px solid var(--line);
  color: var(--muted);
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.65rem;
  cursor: pointer;
  transition: all 0.15s ease;
}

.icon-btn:hover {
  color: var(--ink);
  border-color: var(--accent);
}

.icon-btn.remove:hover {
  background: rgba(231, 76, 60, 0.1);
  border-color: #e74c3c;
  color: #e74c3c;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  text-align: center;
  color: var(--muted);
  gap: 0.3rem;
}

.empty-icon {
  font-size: 2.2rem;
  opacity: 0.25;
}

.empty-state p {
  margin: 0;
  font-size: 0.85rem;
}

.empty-state .meta {
  font-size: 0.72rem;
}

.summary {
  display: grid;
  gap: 0.45rem;
  border-top: 1px solid var(--line);
  padding-top: 0.65rem;
  margin-top: auto;
}

.summary-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.summary p {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}

.format-badge {
  background: rgba(29, 185, 84, 0.08);
  border: 1px solid rgba(29, 185, 84, 0.25);
  color: #1db954;
  font-size: 0.65rem;
  font-weight: 700;
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  text-transform: uppercase;
}

.spotify-link {
  color: #1db954;
  text-decoration: underline;
}

.spotify-link:hover {
  color: #1ed760;
}

.meta {
  color: var(--muted);
  font-size: 0.72rem;
  margin: 0;
}

@media (max-width: 1120px) {
  .converter-grid {
    grid-template-columns: 1fr;
  }
}
</style>
