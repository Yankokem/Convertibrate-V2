<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

onMounted(() => {
  void router.replace('/converter/local')
})
</script>

<template>
  <section class="home-compat">
    <p>Redirecting to File Converter...</p>
  </section>
</template>

<style scoped>
.home-compat {
  display: grid;
  place-items: center;
  min-height: 160px;
  color: var(--muted);
}
</style>
