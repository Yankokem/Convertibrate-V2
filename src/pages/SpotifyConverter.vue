<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'

const store = useAppStore()
const { hydrate, pickOutputFolder } = useSettings()

const spotifyUrl = ref('')
const selectedOutput = async () => {
  await pickOutputFolder('output_dir')
}

onMounted(async () => {
  await hydrate()
})
</script>

<template>
  <section class="spotify-compat card">
    <div class="header">
      <span class="spotify-badge">🟢 Spotify Mode</span>
      <h2>Spotify Playlist Downloader</h2>
      <p>Frontend Mockup — Under Active Development</p>
    </div>

    <div class="mockup-body">
      <div class="form-group">
        <label>
          <span>Spotify Track, Album, or Playlist URL</span>
          <input
            v-model="spotifyUrl"
            type="text"
            placeholder="https://open.spotify.com/playlist/..."
            disabled
          />
        </label>
        <button type="button" disabled class="spotify-btn">Parse URL</button>
      </div>

      <label>
        <span>Output Folder</span>
        <div class="row-inline">
          <input :value="store.settings.output_dir" type="text" readonly />
          <button type="button" disabled @click="selectedOutput">Browse</button>
        </div>
      </label>

      <div class="placeholder-info">
        <p>
          This workflow will wrap local stream recording tools and metadata tags compilers. Feature coming in version 1.1!
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.spotify-compat {
  max-width: 600px;
  margin: 2rem auto;
  padding: 2rem;
  display: grid;
  gap: 1.5rem;
  text-align: center;
  background: radial-gradient(circle at 10% 10%, rgba(30, 215, 96, 0.08), transparent 45%), var(--panel);
}

.spotify-badge {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 0.2rem 0.6rem;
  border-radius: 4px;
  background: rgba(30, 215, 96, 0.15);
  color: #1ed760;
  border: 1px solid #1ed760;
  display: inline-block;
  margin-bottom: 0.5rem;
}

h2 {
  margin: 0;
  color: var(--ink);
}

.mockup-body {
  display: grid;
  gap: 1.2rem;
  text-align: left;
}

.form-group {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.5rem;
  align-items: end;
}

.spotify-btn {
  background: #1ed760;
  color: #121212;
  font-weight: bold;
  border: none;
  cursor: not-allowed;
  opacity: 0.6;
}

.row-inline {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.4rem;
}

.placeholder-info {
  background: var(--panel-2);
  border: 1px solid var(--line);
  padding: 1rem;
  border-radius: 8px;
  font-size: 0.85rem;
  color: var(--muted);
  line-height: 1.4;
}
</style>
