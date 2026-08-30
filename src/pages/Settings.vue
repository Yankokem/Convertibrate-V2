<script setup lang="ts">
import { computed, onMounted, reactive } from 'vue'
import { useSettings } from '../composables/useSettings'
import { useAppStore } from '../store/appStore'
import { validateSettings } from '../validation/settingsValidator'

const store = useAppStore()
const { hydrate, savePatch, pickOutputFolder, refreshTools } = useSettings()

const form = reactive({
  ffmpeg_path: '',
  ffprobe_path: '',
  output_dir: '',
  youtube_output_dir: '',
  youtube_format: 'MP3' as 'MP3' | 'MP4',
  allow_lossless_fallback: true,
  conflict_policy: 'ask' as 'ask' | 'rename' | 'skip' | 'overwrite',
  open_folder_on_complete: true,
  profile: 'Web' as 'Archive' | 'Web' | 'Fast',
  theme_mode: 'Auto' as 'Auto' | 'Light' | 'Dark',
  last_mode: 'local' as 'local' | 'youtube',
  spotify_client_id: '',
  spotify_client_secret: '',
  download_lrc_files: true,
  embed_lyrics: true,
})

const errors = computed(() => validateSettings(form))

onMounted(async () => {
  await hydrate()
  Object.assign(form, store.settings)
})

const saveAll = async (): Promise<void> => {
  if (errors.value.length > 0) {
    store.showToast(errors.value[0], 'error')
    return
  }
  await savePatch({ ...form })
}

const pickFolder = async (field: 'output_dir' | 'youtube_output_dir'): Promise<void> => {
  await pickOutputFolder(field)
  Object.assign(form, store.settings)
}
</script>

<template>
  <section class="settings-grid">
    <article class="card panel">
      <h3>Tools</h3>

      <label>
        <span>ffmpeg path</span>
        <input v-model="form.ffmpeg_path" type="text" />
      </label>

      <label>
        <span>ffprobe path</span>
        <input v-model="form.ffprobe_path" type="text" />
      </label>

      <label>
        <span>yt-dlp path (auto-detected)</span>
        <input :value="store.tools?.ytDlpPath || 'Not detected'" type="text" disabled readonly />
      </label>

      <button type="button" @click="refreshTools">Refresh Tool Status</button>
      <p class="meta" v-if="store.tools">
        {{ store.tools.issues.length > 0 ? store.tools.issues.join(' | ') : 'All tools detected.' }}
      </p>
      <p class="meta">ffmpeg/ffprobe auto-fill from bin folder when settings are empty.</p>
    </article>

    <article class="card panel">
      <h3>Defaults</h3>

      <label>
        <span>Local output folder</span>
        <div class="row-inline">
          <input v-model="form.output_dir" type="text" />
          <button type="button" @click="pickFolder('output_dir')">Browse</button>
        </div>
      </label>

      <label>
        <span>YouTube output folder</span>
        <div class="row-inline">
          <input v-model="form.youtube_output_dir" type="text" />
          <button type="button" @click="pickFolder('youtube_output_dir')">Browse</button>
        </div>
      </label>

      <label>
        <span>YouTube format</span>
        <select v-model="form.youtube_format">
          <option value="MP3">MP3</option>
          <option value="MP4">MP4</option>
        </select>
      </label>

      <label>
        <span>Conflict policy</span>
        <select v-model="form.conflict_policy">
          <option value="ask">Ask every time</option>
          <option value="rename">Auto-rename</option>
          <option value="skip">Skip existing</option>
          <option value="overwrite">Overwrite existing</option>
        </select>
      </label>

      <label>
        <span>Fallback profile</span>
        <select v-model="form.profile">
          <option value="Archive">Archive</option>
          <option value="Web">Web</option>
          <option value="Fast">Fast</option>
        </select>
      </label>

      <label>
        <span>Theme mode</span>
        <select v-model="form.theme_mode">
          <option value="Auto">Auto</option>
          <option value="Light">Light</option>
          <option value="Dark">Dark</option>
        </select>
      </label>

      <label class="check">
        <input v-model="form.allow_lossless_fallback" type="checkbox" />
        <span>Allow lossless fallback</span>
      </label>

      <label class="check">
        <input v-model="form.open_folder_on_complete" type="checkbox" />
        <span>Open output folder when complete</span>
      </label>

      <p class="meta">Fallback behavior is configured here and applies globally to converter runs.</p>

      <button type="button" class="accent" @click="saveAll">Save Settings</button>
    </article>

    <article class="card panel">
      <h3>Spotify Integration</h3>
      <p class="meta">Optional. Required only to retrieve full Spotify playlists and albums (credentials-free mode still supports individual track links).</p>

      <label>
        <span>Spotify Client ID</span>
        <input v-model="form.spotify_client_id" type="text" placeholder="Client ID" />
      </label>

      <label>
        <span>Spotify Client Secret</span>
        <input v-model="form.spotify_client_secret" type="password" placeholder="Client Secret" />
      </label>

      <p class="meta">Create a developer app on the <a href="https://developer.spotify.com/dashboard" target="_blank" class="spotify-link">Spotify Developer Dashboard</a> to obtain credentials.</p>
    </article>

    <article class="card panel">
      <h3>Lyrics & Subtitles</h3>
      <p class="meta">Automatically fetch time-synchronized karaoke subtitles and lyrics for downloaded music.</p>

      <label class="check">
        <input v-model="form.download_lrc_files" type="checkbox" />
        <span>Save synced lyrics (.lrc companion file)</span>
      </label>

      <label class="check">
        <input v-model="form.embed_lyrics" type="checkbox" />
        <span>Embed lyrics into audio file tags</span>
      </label>

      <p class="meta">Synced .lrc files are automatically detected by VLC, Poweramp, Musicolet, Foobar2000, and car media players.</p>
    </article>
  </section>
</template>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(280px, 1fr));
  gap: 0.8rem;
}

.panel {
  display: grid;
  gap: 0.55rem;
}

h3 {
  margin: 0;
  font-size: 1rem;
}

.row-inline {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.4rem;
}

.meta {
  margin: 0;
  color: var(--muted);
}

.check {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

@media (max-width: 900px) {
  .settings-grid {
    grid-template-columns: 1fr;
  }
}
</style>
