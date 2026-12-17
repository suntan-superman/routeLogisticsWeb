import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import process from 'node:process';
const root = process.cwd();
const mocks = resolve(root, '../tests/syncfusion/mocks');
export default defineConfig({
  plugins: [react()],
  resolve: { alias: [
    { find: '../hooks/useWorkspaceQuery', replacement: resolve(mocks, 'workspaceQuery.jsx') },
    { find: '../contexts/AuthContext', replacement: resolve(mocks, 'authContext.jsx') },
  ] },
  server: { host: '127.0.0.1', strictPort: true },
});

