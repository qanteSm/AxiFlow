import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
    root: 'demo',
    resolve: {
        alias: {
            '@axiflow': resolve(__dirname, 'src'),
        },
    },
    server: {
        port: 5173,
        open: true,
    },
    // handle webgpu types
    optimizeDeps: {
        exclude: ['@mlc-ai/web-llm'],
    },
});
