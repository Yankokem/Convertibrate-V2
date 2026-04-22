import { createRouter, createWebHashHistory } from 'vue-router'
import LocalConverterPage from '../pages/LocalConverter.vue'
import YoutubeConverterPage from '../pages/YoutubeConverter.vue'
import HistoryPage from '../pages/History.vue'
import SettingsPage from '../pages/Settings.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/converter/local' },
    { path: '/converter/local', name: 'local-converter', component: LocalConverterPage },
    { path: '/converter/youtube', name: 'youtube-converter', component: YoutubeConverterPage },
    { path: '/history', name: 'history', component: HistoryPage },
    { path: '/settings', name: 'settings', component: SettingsPage },
  ],
})
