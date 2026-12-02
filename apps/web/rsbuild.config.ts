import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

/**
 * Runs before the first paint: puts the theme on <html> so the page never
 * flashes the wrong one. The person's stored choice wins; otherwise the
 * system setting does. Kept tiny and dependency-free because it is inlined.
 */
const themeBootstrap = `(function(){try{var t=localStorage.getItem('gume/theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',t==='dark'?'#201f1c':'#f1efe9')}catch(e){}})();`;

export default defineConfig({
  plugins: [pluginReact()],
  source: { entry: { index: './src/main.tsx' } },
  html: {
    title: 'Gume · Renewal workbench',
    favicon: './public/favicon.svg',
    meta: {
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      description:
        'A prototype workbench that helps a customer-success manager decide where this week’s interventions go.',
      'theme-color': '#f1efe9',
      'mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-title': 'Gume',
      'apple-mobile-web-app-status-bar-style': 'default',
    },
    tags: [
      { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.json' }, head: true },
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }, head: true },
      { tag: 'script', children: themeBootstrap, head: true, append: false },
    ],
  },
  server: {
    port: 5173,
    historyApiFallback: true,
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
