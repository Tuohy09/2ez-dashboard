import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
  {
    // Node backend files (Express server + system-metrics reader)
    files: ['dashboard-refresh.js', 'pc-proxy.js', 'websocket-router.js', 'server.js', 'access-policy.js', 'terminal-server.js', 'download-stream.js', 'widget-proxy.js', 'upstream-proxy.js', 'sys-metrics.js', 'stack-manager.js', 'qbt-proxy.js', 'unmanic-proxy.js', 'file-browser-proxy.js', 'docker-manager.js', 'arr-proxy.js', 'tests/**/*.js', 'vite.config.js'],
    languageOptions: {
      globals: globals.node,
      parserOptions: { sourceType: 'module' },
    },
  },
])
