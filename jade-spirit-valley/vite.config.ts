import { defineConfig } from 'vite';

/** `--mode pages` writes ../index.html and ../play for GitHub Pages and reuses the committed assets instead of copying them. */
export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  return {
    base: './',
    publicDir: pages ? false : 'public',
    define: { __ASSET_BASE__: JSON.stringify(pages ? './jade-spirit-valley/public/assets/' : './assets/') },
    build: { target: 'es2022', chunkSizeWarningLimit: 900, ...(pages && { outDir: '..', assetsDir: 'play', emptyOutDir: false }) },
  };
});
