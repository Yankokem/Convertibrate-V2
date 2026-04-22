<script setup lang="ts">
import { watch } from 'vue'
import AppLayout from './components/layout/AppLayout.vue'
import Toast from './components/ui/Toast.vue'
import { useTheme } from './composables/useTheme'
import { useAppStore } from './store/appStore'

const store = useAppStore()
useTheme()

watch(
  () => store.toastMessage,
  (message) => {
    if (!message) {
      return
    }

    window.setTimeout(() => {
      store.clearToast()
    }, 2200)
  },
)
</script>

<template>
  <AppLayout>
    <RouterView />
  </AppLayout>

  <Toast :message="store.toastMessage" :kind="store.toastKind" />
</template>
