import { createRouter, createWebHashHistory } from 'vue-router'
import StartMenuPage from '../pages/StartMenu.vue'
import LocalConverterPage from '../pages/LocalConverter.vue'
import YoutubeConverterPage from '../pages/YoutubeConverter.vue'
import SpotifyConverterPage from '../pages/SpotifyConverter.vue'
import ImageConverterPage from '../pages/ImageConverter.vue'
import ImageToPdfPage from '../pages/ImageToPdf.vue'
import WordToPdfPage from '../pages/WordToPdf.vue'
import HistoryPage from '../pages/History.vue'
import SettingsPage from '../pages/Settings.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'start-menu', component: StartMenuPage },
    { path: '/converter/local', name: 'local-converter', component: LocalConverterPage },
    { path: '/converter/youtube', name: 'youtube-converter', component: YoutubeConverterPage },
    { path: '/converter/spotify', name: 'spotify-converter', component: SpotifyConverterPage },
    { path: '/converter/image-converter', name: 'image-converter', component: ImageConverterPage },
    { path: '/converter/image-to-pdf', name: 'image-to-pdf', component: ImageToPdfPage },
    { path: '/converter/word-to-pdf', name: 'word-to-pdf', component: WordToPdfPage },
    { path: '/history', name: 'history', component: HistoryPage },
    { path: '/settings', name: 'settings', component: SettingsPage },
  ],
})
