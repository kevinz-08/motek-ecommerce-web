import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    // Orden importa: los alias más específicos antes que '@'.
    alias: [
      { find: /^@\/domain\//, replacement: path.resolve(__dirname, '../../packages/domain/src') + '/' },
      { find: '@motek/domain', replacement: path.resolve(__dirname, '../../packages/domain/src') },
      // `server-only` lanza fuera de un bundle de servidor de Next; en tests es un no-op.
      { find: 'server-only', replacement: path.resolve(__dirname, 'src/lib/__tests__/server-only-stub.ts') },
      { find: /^@\//, replacement: path.resolve(__dirname, 'src') + '/' },
    ],
  },
})
