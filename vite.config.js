import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  root: 'frontend',
  envDir: resolve(__dirname, '.'),
  publicDir: 'assets',
  server: {
    port: 5173,
    open: false,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false
      }
    }
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'frontend/index.html'),
        landingClient: resolve(__dirname, 'frontend/landing-client.html'),
        landingEditor: resolve(__dirname, 'frontend/landing-editor.html'),
        login: resolve(__dirname, 'frontend/login.html'),
        signup: resolve(__dirname, 'frontend/signup.html'),
        signupClient: resolve(__dirname, 'frontend/signup-client.html'),
        signupEditor: resolve(__dirname, 'frontend/signup-editor.html'),
        clientDashboard: resolve(__dirname, 'frontend/client/dashboard.html'),
        clientProjects: resolve(__dirname, 'frontend/client/projects.html'),
        clientProjectNew: resolve(__dirname, 'frontend/client/project-new.html'),
        clientProjectRoom: resolve(__dirname, 'frontend/client/project-room.html'),
        clientDiscover: resolve(__dirname, 'frontend/client/discover.html'),
        clientBilling: resolve(__dirname, 'frontend/client/billing.html'),
        clientProfile: resolve(__dirname, 'frontend/client/profile.html'),
        editorDashboard: resolve(__dirname, 'frontend/editor/dashboard.html'),
        editorMarketplace: resolve(__dirname, 'frontend/editor/marketplace.html'),
        editorProjects: resolve(__dirname, 'frontend/editor/projects.html'),
        editorEarnings: resolve(__dirname, 'frontend/editor/earnings.html'),
        editorPortfolio: resolve(__dirname, 'frontend/editor/portfolio.html'),
        editorProfile: resolve(__dirname, 'frontend/editor/profile.html'),
        opsLogin: resolve(__dirname, 'frontend/ops/login.html'),
        opsDashboard: resolve(__dirname, 'frontend/ops/dashboard.html')
      }
    }
  }
});
