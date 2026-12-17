import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://tutuadetunmbi.com',
  integrations: [
    mdx(),
    sitemap({
      // Private link-only pages: keep them out of the sitemap.
      filter: (page) => !/\/(mediakit|speaker)\/?$/.test(page),
    }),
  ],
  build: {
    format: 'directory',
  },
  markdown: {
    shikiConfig: {
      theme: 'github-light',
    },
  },
});
