import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import cli from '../package.json' with { type: 'json' };

import { planMiddleware } from './worker/dev.mjs';

export default defineConfig({
  vite: { plugins: [{ name: 'recipe-preview', configureServer(server) { server.middlewares.use(planMiddleware); } }] },
  site: cli.homepage,
  integrations: [
    starlight({
      title: 'Scaffold Kit',
      description: 'Build and maintain frontend, API, and full-stack projects from your terminal.',
      favicon: '/mark.png',
      expressiveCode: { defaultProps: { wrap: true } },
      customCss: ['./src/styles/site.css'],
      components: {
        PageTitle: './src/components/PageTitle.astro',
        Header: './src/components/Header.astro',
      },
      sidebar: [
        { label: 'Start here', items: [
          { label: 'Stack composer', link: '/' },
          { slug: 'guides/quickstart', label: 'Installation guide' },
          { slug: 'guides/builder', label: 'Terminal builder' },
        ] },
        { label: 'Work with a recipe', items: [
          { slug: 'guides/presets', label: 'Choose your stack' },
          { slug: 'guides/quality', label: 'Quality and packs' },
          { slug: 'guides/maintenance', label: 'Maintain a project' },
          { slug: 'guides/delivery', label: 'Build and deploy' },
          { slug: 'guides/native', label: 'Native starters' },
        ] },
        { label: 'Reference', items: [
          { slug: 'reference/commands', label: 'CLI commands' },
          { slug: 'reference/catalog', label: 'Stack catalog' },
        ] },
      ],
    }),
  ],
});
