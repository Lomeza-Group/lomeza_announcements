import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === 'root' ? '/' : '/lomeza_announcements/',
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
}));
