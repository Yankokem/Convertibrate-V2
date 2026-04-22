import { computed, watch } from 'vue'
import { useAppStore } from '../store/appStore'

function resolveAutoTheme(): 'dark' | 'light' {
  if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

export function useTheme() {
  const store = useAppStore()

  const resolvedTheme = computed<'dark' | 'light'>(() => {
    const mode = store.settings.theme_mode
    if (mode === 'Auto') {
      return resolveAutoTheme()
    }
    return mode === 'Dark' ? 'dark' : 'light'
  })

  watch(
    resolvedTheme,
    (value) => {
      document.documentElement.setAttribute('data-theme', value)
    },
    { immediate: true },
  )

  return {
    resolvedTheme,
  }
}
