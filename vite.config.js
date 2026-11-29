import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.js',
      formats: ['es'],
      fileName: () => 'plesiosaur.js',
    },
    target: 'es2022',
  },
  test: {
    include: ['test/**/*.test.js'],
    environment: 'node',
  },
});
