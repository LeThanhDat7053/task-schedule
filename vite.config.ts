import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // injectManifest: dùng service worker tự viết (src/sw.ts) để xử lý
      // push notification, notificationclick và background sync.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt', // hỏi người dùng trước khi cập nhật phiên bản mới
      injectRegister: false, // tự đăng ký qua virtual:pwa-register/react (UpdatePrompt)
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png', 'icons/*.png'],
      manifest: {
        id: '/',
        name: 'Lịch Việc — Task & Schedule',
        short_name: 'Lịch Việc',
        description: 'Lịch & ghi chú công việc: xem kế hoạch hôm nay, ngày mai, đặt nhắc việc, dùng cả khi offline.',
        lang: 'vi',
        dir: 'ltr',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#4f46e5',
        background_color: '#0f172a',
        categories: ['productivity', 'utilities'],
        icons: [
          { src: '/icons/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Home-screen shortcuts (nhấn giữ icon app trên Android / chuột phải trên desktop)
        shortcuts: [
          {
            name: 'Thêm việc mới',
            short_name: 'Thêm việc',
            url: '/?new=1&source=shortcut',
            icons: [{ src: '/icons/shortcut-add.png', sizes: '96x96', type: 'image/png' }],
          },
          {
            name: 'Lịch hôm nay',
            short_name: 'Hôm nay',
            url: '/?focus=1&source=shortcut',
            icons: [{ src: '/icons/shortcut-today.png', sizes: '96x96', type: 'image/png' }],
          },
          {
            name: 'Lịch tháng',
            short_name: 'Lịch',
            url: '/calendar?view=month&source=shortcut',
            icons: [{ src: '/icons/shortcut-calendar.png', sizes: '96x96', type: 'image/png' }],
          },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      devOptions: {
        enabled: true, // bật SW cả khi `npm run dev` để test push/offline
        type: 'module',
        navigateFallback: 'index.html',
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        // Code splitting: tách vendor lớn ra chunk riêng để cache lâu dài
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          data: ['dexie', 'dexie-react-hooks', '@tanstack/react-query', 'zustand'],
          dnd: ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
        },
      },
    },
  },
});
