<script setup lang="ts">
const props = defineProps<{
  value: number
  label?: string
}>()

const clamped = Math.max(0, Math.min(100, props.value))
</script>

<template>
  <div class="bar-wrap">
    <div class="bar">
      <div class="fill" :style="{ width: `${clamped}%` }" />
    </div>
    <small>{{ label ?? `${clamped.toFixed(1)}%` }}</small>
  </div>
</template>

<style scoped>
.bar-wrap {
  display: grid;
  gap: 0.35rem;
}

.bar {
  height: 0.55rem;
  border-radius: 999px;
  background: var(--panel-3);
  overflow: hidden;
}

.fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
  transition: width 0.2s ease;
}

small {
  color: var(--muted);
}
</style>
