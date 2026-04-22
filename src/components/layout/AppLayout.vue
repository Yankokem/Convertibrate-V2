<script setup lang="ts">
import Sidebar from './Sidebar.vue'
import TitleBar from './TitleBar.vue'
</script>

<template>
  <div class="layout">
    <Sidebar />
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
