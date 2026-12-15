import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { sourcemap: false },
  server: {
    proxy: {
      '/dashboard-api': { target: process.env.DASHBOARD_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false },
      '/pc-api': { target: process.env.PC_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false, ws: true },
      '/widget-api': { target: 'http://127.0.0.1:3080', changeOrigin: false },
      '/arr-api': { target: process.env.ARR_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false },
      '/docker-api': { target: process.env.DOCKER_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false },
      '/files-api': { target: process.env.FILES_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false },
      '/um-api': { target: process.env.UNMANIC_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false },
      '/qbt': { target: process.env.QBT_PROXY_TARGET || 'http://127.0.0.1:3080', changeOrigin: false },
      '/stack-api': { target: 'http://127.0.0.1:3080', changeOrigin: false },
      '/sys-api':   { target: 'http://127.0.0.1:3080', changeOrigin: false },
      '/terminal':  { target: 'http://127.0.0.1:3080', changeOrigin: false, ws: true },
      '/speedtest': { target: 'http://127.0.0.1:3080', changeOrigin: false },
    }
  }
})
