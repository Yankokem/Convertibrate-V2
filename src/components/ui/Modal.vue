<script setup lang="ts">
const model = defineModel<boolean>({ required: true })
defineProps<{ title: string }>()
</script>

<template>
  <teleport to="body">
    <div v-if="model" class="overlay" @click.self="model = false">
      <section class="panel">
        <header>
          <h3>{{ title }}</h3>
          <button type="button" class="ghost" @click="model = false">Close</button>
        </header>
        <slot />
      </section>
    </div>
  </teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.42);
  display: grid;
  place-items: center;
  z-index: 60;
}

.panel {
  width: min(720px, 90vw);
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--panel);
  padding: 1rem;
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.65rem;
}

h3 {
  margin: 0;
}

.ghost {
  background: transparent;
}
</style>
