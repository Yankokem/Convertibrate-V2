<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const maximized = ref(false)

const title = computed(() => {
  if (route.path === '/') {
    return 'Convertibrate Workspace'
  }
  if (route.path === '/converter/local') {
    return 'Video & Audio Transcoder'
  }
  if (route.path === '/converter/youtube') {
    return 'YouTube MP3/MP4 Downloader'
  }
  if (route.path === '/converter/spotify') {
    return 'Spotify Music Downloader'
  }
  if (route.path === '/converter/image-converter') {
    return 'Image Format Converter'
  }
  if (route.path === '/converter/image-to-pdf') {
    return 'Image to PDF Document'
  }
  if (route.path === '/converter/word-to-pdf') {
    return 'Word to PDF Document'
  }
  if (route.path === '/history') {
    return 'Run History'
  }
  if (route.path === '/settings') {
    return 'App Settings'
  }
  return 'Convertibrate Console'
})

const refreshWindowState = async (): Promise<void> => {
  maximized.value = await window.api.isWindowMaximized()
}

const minimizeWindow = async (): Promise<void> => {
  await window.api.minimizeWindow()
}

const toggleMaximize = async (): Promise<void> => {
  await window.api.toggleMaximizeWindow()
  await refreshWindowState()
}

const closeWindow = async (): Promise<void> => {
  await window.api.closeWindow()
}

onMounted(async () => {
  await refreshWindowState()
})
</script>

<template>
  <header class="titlebar" @dblclick="route.path !== '/' ? toggleMaximize() : undefined">
    <div class="title-wrap">
      <h2>{{ title }}</h2>
      <slot />
    </div>

    <div class="window-controls">
      <button type="button" class="ctrl" aria-label="Minimize" @click.stop="minimizeWindow">-</button>
      <button
        v-if="route.path !== '/'"
        type="button"
        class="ctrl"
        :aria-label="maximized ? 'Restore' : 'Maximize'"
        @click.stop="toggleMaximize"
      >
        {{ maximized ? '□' : '▢' }}
      </button>
      <button type="button" class="ctrl close" aria-label="Close" @click.stop="closeWindow">x</button>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--panel) 90%, transparent);
  backdrop-filter: blur(5px);
  -webkit-app-region: drag;
}

h2 {
  margin: 0;
  font-size: 1.05rem;
  color: var(--ink);
}

.title-wrap {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.window-controls {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  -webkit-app-region: no-drag;
}

.ctrl {
  min-width: 1.9rem;
  padding: 0.15rem 0.35rem;
  line-height: 1;
  border-radius: 8px;
}

.close:hover {
  background: #b94747;
  color: #fff;
}
</style>
