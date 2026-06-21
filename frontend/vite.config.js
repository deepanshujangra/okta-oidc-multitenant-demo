import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server runs on :5173 (the origin the Express API allows via CORS and
// redirects back to after the OIDC callback — keep it in sync with FRONTEND_URL
// in the backend's .env).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
