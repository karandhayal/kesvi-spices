import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  ssr: {
    // Server-only packages stay external in the SSR bundle.
    external: ['sequelize', 'mysql2', 'sqlite3', 'sharp', 'pdfkit', 'nodemailer'],
  },
  build: { target: 'es2022' },
});
