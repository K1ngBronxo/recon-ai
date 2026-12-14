import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// index.html is the static landing page; app.html is the React app and serves every other path.
const appRoutes = () => ({
  name: "app-routes",
  configureServer(server: { middlewares: { use(fn: (req: { url?: string; headers: Record<string, string | string[] | undefined> }, res: unknown, next: () => void) => void): void } }) {
    server.middlewares.use((req, _res, next) => {
      const path = (req.url ?? "/").split("?")[0];
      if (path !== "/" && !path.includes(".") && !path.startsWith("/@") && String(req.headers.accept).includes("text/html")) req.url = "/app.html";
      next();
    });
  },
});

export default defineConfig({
  plugins: [react(), appRoutes()],
  server: {
    port: 5173,
    open: true,
  },
  build: {
    target: "es2022",
    rollupOptions: { input: { main: "index.html", app: "app.html" } },
  },
});
