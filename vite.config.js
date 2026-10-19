import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { handleApiRequest } from './api/_handler.js';

function azureDevOpsApiPlugin() {
  const attachMiddleware = (server) => {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url.startsWith('/api/')) {
        return next();
      }
      await handleApiRequest(req, res);
    });
  };

  return {
    name: 'azure-devops-api',
    configureServer(server) {
      attachMiddleware(server);
    },
    configurePreviewServer(server) {
      attachMiddleware(server);
    },
  };
}

export default defineConfig({
  plugins: [react(), azureDevOpsApiPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
