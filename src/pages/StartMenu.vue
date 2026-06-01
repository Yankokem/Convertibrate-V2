<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

interface WorkflowCard {
  id: string
  title: string
  subtitle: string
  description: string
  icon: string
  category: 'Media' | 'Document' | 'Image'
  route: string
  badge?: string
}

const workflows: WorkflowCard[] = [
  {
    id: 'youtube',
    title: 'YouTube Converter',
    subtitle: 'Audio/Video',
    description: 'Convert online YouTube streams to MP3 or MP4.',
    icon: '🔴',
    category: 'Media',
    route: '/converter/youtube',
    badge: 'Popular',
  },
  {
    id: 'local',
    title: 'Media Transcoder',
    subtitle: 'Stream Copy & Code',
    description: 'Lossless video/audio copy using fast presets.',
    icon: '🎬',
    category: 'Media',
    route: '/converter/local',
  },
  {
    id: 'image-converter',
    title: 'Image Converter',
    subtitle: 'Format Transcode',
    description: 'Translate JPG, PNG, WEBP, and BMP formats.',
    icon: '🖼️',
    category: 'Image',
    route: '/converter/image-converter',
  },
  {
    id: 'image-to-pdf',
    title: 'Image to PDF',
    subtitle: 'PDF Compiler',
    description: 'Bundle PNG, JPG, or WEBP images into one PDF.',
    icon: '📄',
    category: 'Document',
    route: '/converter/image-to-pdf',
    badge: 'New',
  },
  {
    id: 'word-to-pdf',
    title: 'Word to PDF',
    subtitle: 'DOCX to PDF',
    description: 'Render Word documents (.docx) to PDF offscreen.',
    icon: '📝',
    category: 'Document',
    route: '/converter/word-to-pdf',
    badge: 'New',
  },
]

const navigateTo = async (path: string) => {
  await window.api.setWindowSize(1150, 720, true)
  void router.push(path)
}

onMounted(async () => {
  await window.api.setWindowSize(375, 900, false)
})
</script>

<template>
  <div class="startup-container">
    <header class="launcher-header">
      <div class="logo-badge">Convertibrate</div>
      <h1 class="launcher-title">Conversion Launcher</h1>
      <p class="launcher-subtitle">
        Select a workspace below to transcode files or fetch stream downloads.
      </p>
    </header>

    <div class="workflows-grid">
      <div
        v-for="flow in workflows"
        :key="flow.id"
        class="workflow-card"
        :class="flow.id"
        @click="navigateTo(flow.route)"
      >
        <div class="card-glow" />
        <div class="icon-wrap">{{ flow.icon }}</div>
        
        <div class="card-content">
          <div class="card-meta">
            <span class="category-tag" :class="flow.category.toLowerCase()">{{ flow.category }}</span>
            <span v-if="flow.badge" class="card-badge">{{ flow.badge }}</span>
          </div>
          <h2 class="card-title">{{ flow.title }}</h2>
          <p class="card-desc">{{ flow.description }}</p>
        </div>
      </div>
    </div>

    <footer class="launcher-footer">
      <p>Local Binaries: ffmpeg, ffprobe, yt-dlp</p>
    </footer>
  </div>
</template>

<style scoped>
.startup-container {
  max-width: 345px;
  margin: 0 auto;
  padding: 1rem 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
  height: 100vh;
  justify-content: start;
  overflow: hidden;
}

.launcher-header {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  margin-top: 0.2rem;
}

.logo-badge {
  background: linear-gradient(135deg, var(--accent), var(--accent-strong));
  color: var(--accent-ink-strong);
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  box-shadow: 0 2px 6px rgba(44, 165, 141, 0.15);
}

.launcher-title {
  margin: 0.2rem 0 0 0;
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: -0.02em;
}

.launcher-subtitle {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
  max-width: 290px;
  line-height: 1.35;
}

.workflows-grid {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  width: 100%;
}

.workflow-card {
  position: relative;
  width: 100%;
  height: 98px;
  background: color-mix(in srgb, var(--panel) 92%, transparent);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0.6rem 0.8rem;
  cursor: pointer;
  overflow: hidden;
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0.8rem;
  box-shadow: var(--panel-shadow);
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.workflow-card:hover {
  transform: translateY(-2px);
  border-color: var(--accent);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.35), 0 0 10px rgba(44, 165, 141, 0.15);
}

.card-glow {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: radial-gradient(circle at top left, rgba(44, 165, 141, 0.08), transparent 60%);
  opacity: 0;
  transition: opacity 0.25s ease;
}

.workflow-card:hover .card-glow {
  opacity: 1;
}

.card-badge {
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 0.52rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  padding: 0.05rem 0.25rem;
  border-radius: 3px;
  border: 1px solid var(--accent);
  margin-left: auto;
}

.icon-wrap {
  font-size: 1.5rem;
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--panel-2);
  border-radius: 8px;
  border: 1px solid var(--line);
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.1);
  transition: all 0.25s ease;
}

.workflow-card:hover .icon-wrap {
  transform: scale(1.06) rotate(3deg);
  background: var(--accent-soft);
  border-color: var(--accent);
}

.card-content {
  display: flex;
  flex-direction: column;
  align-items: start;
  gap: 0.08rem;
  overflow: hidden;
  width: 100%;
}

.card-meta {
  display: flex;
  align-items: center;
  width: 100%;
}

.category-tag {
  font-size: 0.55rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 0.05rem 0.25rem;
  border-radius: 3px;
}

.category-tag.media {
  background: rgba(214, 69, 69, 0.15);
  color: #ff6b6b;
}

.category-tag.document {
  background: rgba(44, 165, 141, 0.15);
  color: var(--accent-ink);
}

.category-tag.image {
  background: rgba(187, 107, 217, 0.15);
  color: #d683ff;
}

.card-title {
  margin: 0.1rem 0;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink);
  width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-desc {
  margin: 0;
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.3;
  width: 100%;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-align: left;
}

.launcher-footer {
  text-align: center;
  color: var(--muted);
  font-size: 0.68rem;
  border-top: 1px solid var(--line);
  padding-top: 0.6rem;
  margin-top: auto;
}
</style>
