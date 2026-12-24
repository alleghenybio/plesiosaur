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
    // A file's first test also loads RDKit.js's WebAssembly, which can take seconds on a busy CI machine.
    testTimeout: 30_000,
  },
});
