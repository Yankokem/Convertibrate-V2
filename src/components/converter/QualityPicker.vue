<script setup lang="ts">
import type { FallbackProfile } from '../../shared/ipc'

defineProps<{
  profile: FallbackProfile
  fallbackEnabled: boolean
}>()

const emit = defineEmits<{
  'update:profile': [FallbackProfile]
  'update:fallbackEnabled': [boolean]
}>()
</script>

<template>
  <div class="quality-grid">
    <label class="field">
      <span>Fallback Profile</span>
      <select :value="profile" @change="emit('update:profile', ($event.target as HTMLSelectElement).value as FallbackProfile)">
        <option value="Archive">Archive</option>
        <option value="Web">Web</option>
        <option value="Fast">Fast</option>
      </select>
    </label>

    <label class="toggle">
      <input
        type="checkbox"
        :checked="fallbackEnabled"
        @change="emit('update:fallbackEnabled', ($event.target as HTMLInputElement).checked)"
      />
      <span>Allow lossless fallback for incompatible codecs</span>
    </label>
  </div>
</template>

<style scoped>
.quality-grid {
  display: grid;
  gap: 0.5rem;
}

.field {
  display: grid;
  gap: 0.35rem;
}

.toggle {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

span {
  color: var(--muted);
}
</style>
