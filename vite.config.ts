import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Witan, the first-party app of the Spaces Inbox (WORKBENCH_MODES_SPEC §9). https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
});
