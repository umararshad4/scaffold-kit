import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import cli from '../package.json' with { type: 'json' };

export default defineConfig({
  site: cli.homepage,
  integrations: [
    starlight({
      title: 'Scaffold Kit',
      description: 'Build and maintain frontend, API, and full-stack projects from your terminal.',
      favicon: '/mark.png',
      customCss: ['./src/styles/site.css'],
      components: {
        Header: './src/components/Header.astro',
        Hero: './src/components/Hero.astro',
      },
      sidebar: [
        { label: 'Get started', items: [
          { slug: 'guides/quickstart', label: 'Install and run' },
          { slug: 'guides/builder', label: 'Interactive builder' },
        ] },
        { label: 'Work with a recipe', items: [
          { slug: 'guides/presets', label: 'Choose your stack' },
          { slug: 'guides/maintenance', label: 'Maintain a project' },
          { slug: 'guides/delivery', label: 'Build and deploy' },
          { slug: 'guides/native', label: 'Native starters' },
        ] },
        { label: 'Reference', items: [
          { slug: 'reference/commands', label: 'CLI commands' },
          { slug: 'reference/catalog', label: 'Recipe catalog' },
          { slug: 'reference/verification', label: 'Verification' },
        ] },
      ],
    }),
  ],
});
