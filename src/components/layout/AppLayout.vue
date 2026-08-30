<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import Sidebar from './Sidebar.vue'
import TitleBar from './TitleBar.vue'

const route = useRoute()

onMounted(async () => {
  if (route.path !== '/') {
    await window.api.setWindowSize(1150, 720, true)
  }
})
</script>

<template>
  <div class="layout" :class="{ 'startup-layout': route.path === '/' }">
    <Sidebar v-if="route.path !== '/'" />
    <section class="content">
      <TitleBar>
        <slot name="title-right" />
      </TitleBar>
      <main class="main">
        <slot />
      </main>
    </section>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  min-height: 100vh;
  background: radial-gradient(circle at 10% 10%, var(--bg-fx), transparent 40%), var(--bg);
}

.layout.startup-layout {
  grid-template-columns: 1fr;
  height: 100vh;
  overflow: hidden;
}

.layout.startup-layout .content {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
}

.layout.startup-layout .main {
  flex: 1;
  padding: 0;
  overflow: hidden;
}

.content {
  min-width: 0;
}

.main {
  padding: 1rem;
}

@media (max-width: 900px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>

