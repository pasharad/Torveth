import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const local = {
  host: '127.0.0.1',
  proxy: { '/v1/': 'http://127.0.0.1:8080' },
}

export default defineConfig({
  plugins: [react()],
  server: {
    ...local,
    fs: { allow: ['.', '../docs/handoff/tokens.css', '../examples/api-qa.json'] },
  },
  preview: local,
  test: { include: ['src/**/*.test.ts'] },
})
