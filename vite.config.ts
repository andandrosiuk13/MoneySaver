import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Локально: `npm run dev:api` піднімає Worker + D1 на :8787, `npm run dev` — інтерфейс,
// який проксує /api на Worker. У продакшні Worker сам віддає і /api, і статику з dist/.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
