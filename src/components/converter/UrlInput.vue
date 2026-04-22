<script setup lang="ts">
const model = defineModel<string>({ required: true })
defineProps<{ disabled?: boolean }>()

const emit = defineEmits<{
  add: []
}>()
</script>

<template>
  <div class="url-input">
    <input v-model="model" type="text" placeholder="Paste YouTube URL..." :disabled="disabled" />
    <button type="button" :disabled="disabled" @click="emit('add')">Add URL</button>
  </div>
</template>

<style scoped>
.url-input {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.5rem;
}
</style>
