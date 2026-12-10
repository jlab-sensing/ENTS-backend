import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const processEnvValues = {
    'process.env': Object.entries(env).reduce((prev, [key, val]) => {
      return {
        ...prev,
        [key]: val,
      };
    }, {}),
  };
  return {
    define: processEnvValues,
    // Redirect @mui/icons-material subpath imports to its native ESM build so
    // Vite 8 / Rolldown (with "type": "module") does not wrap CJS __esModule exports.
    resolve: {
      alias: [
        {
          find: /^@mui\/icons-material\/(?!esm\/)(.+)$/,
          replacement: '@mui/icons-material/esm/$1',
        },
      ],
    },
    server: {
      proxy: {
        '^/api': {
          target: 'http://backend:8000/',
          changeOrigin: true,
          secure: false,
          ws: true,
          // rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
      watch: {
        usePolling: true,
      },
      host: true,
      port: 3000,
    },
    build: {
      rolldownOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              return id.toString().split('node_modules/')[1].split('/')[0].toString();
            }
          },
        },
        treeshake: {
          manualPureFunctions: mode === 'production' ? ['console.log'] : [],
        },
      },
      outDir: 'build',
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/vitest.setup.js'],
      coverage: {
        provider: 'istanbul',
        include: ['src/**/*.{js,jsx}'], // specify files to include
        exclude: ['src/generated/**/*.ts'], // specify files to exclude
        reporter: ['text', 'json', 'html'],
      },
      server: {
        deps: {
          inline: ['vitest-canvas-mock'],
        },
      },
      pool: 'threads',
      maxWorkers: 1,
      environmentOptions: {
        jsdom: {
          resources: 'usable',
        },
      },
    },
    plugins: [react()],
  };
});
