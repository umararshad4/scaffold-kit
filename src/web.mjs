import { readFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import { atLeast, workbenchRevision } from './catalog.mjs';
import { workspaceView } from './workbench.mjs';
import { panelComponent } from './web-panels.mjs';
import { reactProfile } from './react.mjs';
import { queryProfile } from './query.mjs';

const viteVersion = '8.4.0';
const scripts = { dev: 'vite', build: 'vite build', preview: 'vite preview' };

const frameworks = {
  react: {
    title: 'React', extension: 'jsx', plugin: '@vitejs/plugin-react',
    dependencies: { react: '19.3.1', 'react-dom': '19.3.1' },
    devDependencies: { '@vitejs/plugin-react': '6.3.0' },
    entryImport: "import { createRoot } from 'react-dom/client';",
    mount: "createRoot(document.querySelector('#app')).render(<Home />);",
  },
  vue: {
    title: 'Vue', extension: 'vue', plugin: '@vitejs/plugin-vue',
    dependencies: { vue: '3.5.46' },
    devDependencies: { '@vitejs/plugin-vue': '6.0.11' },
    entryImport: "import { createApp } from 'vue';",
    mount: "createApp(Home).mount('#app');",
  },
  svelte: {
    title: 'Svelte', extension: 'svelte', plugin: '@sveltejs/vite-plugin-svelte',
    dependencies: { svelte: '5.59.2' },
    devDependencies: { '@sveltejs/vite-plugin-svelte': '7.3.2' },
    entryImport: "import { mount } from 'svelte';",
    mount: "mount(Home, { target: document.querySelector('#app') });",
  },
  preact: {
    title: 'Preact', extension: 'jsx', plugin: '@preact/preset-vite',
    dependencies: { preact: '11.2.0' },
    devDependencies: { '@preact/preset-vite': '2.10.6', '@babel/core': '7.29.16' },
    entryImport: "import { render } from 'preact';",
    mount: "render(<Home />, document.querySelector('#app'));",
  },
  solid: {
    title: 'Solid', extension: 'jsx', plugin: '@solidjs/vite-plugin',
    dependencies: { 'solid-js': '2.0.4', '@solidjs/web': '2.0.4' },
    devDependencies: { '@solidjs/vite-plugin': '3.0.1' },
    entryImport: "import { render } from '@solidjs/web';",
    mount: "render(() => <Home />, document.querySelector('#app'));",
  },
  vanilla: {
    title: 'Vanilla JavaScript', extension: 'js',
    dependencies: {}, devDependencies: {},
    mount: "Home(document.querySelector('#app'));",
  },
};

function template(filename) {
  return readFileSync(new URL('../templates/web/' + filename, import.meta.url), 'utf8');
}

function packageFile(plan, name, dependencies, devDependencies) {
  const manifest = { name: plan.name + '-' + name, private: true, type: 'module', scripts };
  if (name === 'web' && plan.language === 'typescript') {
    manifest.scripts = { ...scripts, typecheck: 'tsc --noEmit', build: 'tsc --noEmit && vite build' };
  }
  if (Object.keys(dependencies).length) manifest.dependencies = dependencies;
  manifest.devDependencies = { vite: viteVersion, ...devDependencies };
  return JSON.stringify(manifest, null, 2) + '\n';
}

function hostConfig(plan, framework) {
  const proxyApi = plan.mode === 'fullstack';
  const imports = [proxyApi
    ? "import { defineConfig, loadEnv } from 'vite';"
    : "import { defineConfig } from 'vite';"];
  const plugins = [];
  if (framework.plugin) {
    const importName = plan.frontend === 'svelte' ? '{ svelte }' : plan.frontend;
    imports.push(`import ${importName} from '${framework.plugin}';`);
    const vueElements = plan.frontend === 'vue' && !atLeast(plan.catalogVersion, workbenchRevision)
      ? "{ template: { compilerOptions: { isCustomElement: tag => tag.startsWith('kit-') } } }"
      : '';
    plugins.push(`${plan.frontend}(${vueElements})`);
  }
  if (plan.style === 'tailwind') {
    imports.push("import tailwind from '@tailwindcss/vite';");
    plugins.push('tailwind()');
  }
  const pluginLine = plugins.length ? `  plugins: [${plugins.join(', ')}],\n` : '';
  const server = proxyApi
    ? `  server: {
    port: Number(process.env.WEB_PORT || 5173),
    strictPort: true,
    proxy: { '/api': loadEnv(mode, process.cwd(), 'API_').API_ORIGIN || 'http://127.0.0.1:3001' },
  },`
    : '  server: { port: Number(process.env.WEB_PORT || 5173), strictPort: true },';
  const alias = plan.language === 'typescript' ? '  resolve: { tsconfigPaths: true },\n' : '';
  const config = `{\n${pluginLine}${alias}${server}\n}`;
  const expression = proxyApi ? `({ mode }) => (${config})` : config;
  return `${imports.join('\n')}\n\nexport default defineConfig(${expression});\n`;
}

function integrations(plan) {
  const active = [];
  if (plan.mode === 'fullstack') active.push(['api-status', 'health']);
  if (plan.sync === 'yjs') active.push(['shared-list', 'notes']);
  if (plan.architecture === 'microfrontend') active.push(['remote-panel', 'remote']);
  return active.map(([element, feature]) => ({
    element: 'kit-' + element,
    template: element + '.js',
    source: plan.structure === 'feature'
      ? `features/${feature}/${element}.js`
      : `components/${element}.js`,
  }));
}

function homeMarkup(plan, framework, source, panels, button) {
  const extras = panels.map(({ element }) => `  <${element}></${element}>`);
  return [
    '<main>',
    '  <header>',
    `    <h1>${plan.name}</h1>`,
    `    <p>${framework.title} · Vite</p>`,
    '  </header>',
    '  <section>',
    '    <h2>Local state</h2>',
    `    <p>Edit <code>src/${source}</code> to change this view.</p>`,
    `    ${button}`,
    '  </section>',
    ...(plan.ui && plan.ui !== 'none' ? ['  <section><h2>Components</h2><ExampleDialog /></section>'] : []),
    ...extras,
    '</main>',
  ].join('\n');
}

function homeView(plan, framework, source, panels) {
  const markup = button => homeMarkup(plan, framework, source, panels, button);
  if (plan.frontend === 'vue') {
    const button = '<button type="button" @click="count++">Count {{ count }}</button>';
    return `<script setup>\nimport { ref } from 'vue';\nconst count = ref(0);\n</script>\n\n<template>\n${markup(button)}\n</template>\n`;
  }
  if (plan.frontend === 'svelte') {
    const button = '<button type="button" onclick={() => count++}>Count {count}</button>';
    return `<script>\n  let count = $state(0);\n</script>\n\n${markup(button)}\n`;
  }
  if (plan.frontend === 'vanilla') {
    const button = '<button type="button" data-counter>Count 0</button>';
    const quoted = '`' + markup(button) + '`';
    return `export default function Home(root) {
  root.innerHTML = ${quoted};
  let count = 0;
  const button = root.querySelector('[data-counter]');
  button.addEventListener('click', () => {
    count += 1;
    button.textContent = 'Count ' + count;
  });
}
`;
  }
  const solid = plan.frontend === 'solid';
  const hook = solid ? 'createSignal' : 'useState';
  const library = plan.frontend === 'preact' ? 'preact/hooks' : solid ? 'solid-js' : 'react';
  const value = solid ? 'count()' : 'count';
  const button = `<button type="button" onClick={() => setCount(value => value + 1)}>Count {${value}}</button>`;
  const jsx = markup(button).split('\n').map(line => '    ' + line).join('\n');

  const dialogImport = plan.ui && plan.ui !== 'none' ? "import ExampleDialog from '@/components/ExampleDialog';\n" : '';
  return `${dialogImport}import { ${hook} } from '${library}';

export default function Home() {
  const [count, setCount] = ${hook}(0);
  return (
${jsx}
  );
}
`;
}

function hostIndex(name, entry) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${name}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/${entry}"></script>
  </body>
</html>
`;
}

function vanillaWorkspace(plan, file, panels) {
  const shared = file.startsWith('pages/') ? '../' : '../../';
  const healthPanel = `    <section>
      <h2>API connection</h2>
      <p role="status" data-health></p>
      <button type="button" data-refresh>Check connection</button>
    </section>
`;
  const healthSetup = `
  const status = root.querySelector('[data-health]');
  const refresh = root.querySelector('[data-refresh]');
  async function check() {
    refresh.disabled = true;
    status.textContent = 'Checking connection…';
    status.textContent = await apiStatus();
    refresh.disabled = false;
  }
  refresh.addEventListener('click', check);
  void check();
`;
  return template('workspace/Home.js')
    .replace('__SHARED__', shared)
    .replace('__HEALTH_IMPORT__', plan.hasApi ? "import { apiStatus } from '" + shared + "health.js';\n" : '')
    .replace('__PROJECT__', plan.name)
    .replace('__CONTEXT__', plan.hasApi ? plan.backend + ' API' : 'Web workspace')
    .replace('__HEALTH_PANEL__', plan.hasApi ? healthPanel : '')
    .replace('__PANELS__', panels.map(panel => '    <' + panel.element + '></' + panel.element + '>\n').join(''))
    .replace('__HEALTH_SETUP__', plan.hasApi ? healthSetup : '');
}

export function webFiles(plan) {
  if (plan.frontend === 'none') return {};
  const framework = frameworks[plan.frontend];
  const files = {};
  const write = (location, content) => { files[path.join(plan.webDir, location)] = content; };
  const directory = plan.structure === 'feature' ? 'features/home' : 'pages';
  const typed = plan.frontend === 'react' && plan.language === 'typescript';
  const modern = atLeast(plan.catalogVersion, workbenchRevision);
  const typedWeb = modern && plan.language === 'typescript';
  const home = `${directory}/Home.${(typed || typedWeb && framework.extension === 'jsx') ? 'tsx' : framework.extension}`;
  const entry = typed || typedWeb && framework.extension === 'jsx' ? 'main.tsx' : typedWeb ? 'main.ts' : framework.extension === 'jsx' ? 'main.jsx' : 'main.js';
  const panels = integrations(plan).filter(p => !modern || p.element !== 'kit-api-status');
  const profile = typed ? reactProfile(plan, home, modern ? [] : panels) : undefined;
  const appImport = profile?.routed ? "import AppRouter from './router';" : `import Home from './${home}';`;
  const imports = [framework.entryImport, appImport, "import './styles.css';"];
  for (const panel of panels) {
    if (modern && plan.frontend !== 'vanilla') {
      panel.name = panel.element === 'kit-shared-list' ? 'SharedList' : 'RemotePanel';
      panel.component = path.join(path.dirname(panel.source), panel.name + '.' + home.split('.').at(-1));
      write('src/' + panel.component, panelComponent(plan, panel.template.slice(0, -3)));
      write('src/' + panel.source, template('workspace/' + panel.template).replaceAll('__PROJECT__', plan.name));
      if (typedWeb) write('src/' + panel.source.replace(/\.js$/, '.d.ts'), template('workspace/' + panel.template.replace(/\.js$/, '.d.ts')));
    } else {
      imports.push(`import './${panel.source}';`);
      write('src/' + panel.source, template(panel.template).replaceAll('__PROJECT__', plan.name));
    }
  }
  const query = modern ? queryProfile(plan, home, typedWeb) : undefined;
  if (query) {
    panels.push(query.panel);
    imports.splice(2, 0, ...query.imports);
    for (const [file, body] of Object.entries(query.files)) write(file, body);
  }
  const dependencies = { ...framework.dependencies, ...profile?.dependencies, ...query?.dependencies };
  const devDependencies = { ...framework.devDependencies, ...profile?.devDependencies };
  if (plan.sync === 'yjs') Object.assign(dependencies, { yjs: '13.6.33', 'y-indexeddb': '9.0.12' });
  const tailwind = plan.style === 'tailwind';
  if (tailwind) Object.assign(devDependencies, { tailwindcss: '4.3.5', '@tailwindcss/vite': '4.3.5' });
  const tailwindStyles = '@import "tailwindcss";\n\n@layer base {\n  code { @apply rounded bg-slate-100 px-1; }\n}\n\n';

  write('package.json', packageFile(plan, 'web', dependencies, devDependencies));
  write('index.html', hostIndex(plan.name, entry));
  write('vite.config.js', hostConfig(plan, framework));
  const mount = typed ? `const root = document.getElementById('app');\nif (!root) throw Error('Missing app container');\ncreateRoot(root).render(<${profile.routed ? 'AppRouter' : 'Home'} />);` : typedWeb ? framework.mount.replace("document.querySelector('#app')", "document.getElementById('app')!") : framework.mount;
  write('src/' + entry, imports.filter(Boolean).join('\n') + '\n\n' + (query ? query.mount(mount) : mount) + '\n');
  const view = !modern ? homeView(plan, framework, home, panels) : plan.frontend === 'vanilla'
    ? vanillaWorkspace(plan, home, panels) : workspaceView(plan, home, panels);
  write('src/' + home, view);
  if (modern) {
    write('src/checklist.js', template('workspace/checklist.js').replace('__PROJECT__', plan.name));
    if (typedWeb) write('src/checklist.d.ts', 'export interface Item { label: string; done: boolean }\nexport function loadChecklist(): Item[];\nexport function toggleItem(items: Item[], index: number): Item[];\n');
    if (plan.hasApi) {
      write('src/health.js', template('workspace/health.js'));
      if (typedWeb) write('src/health.d.ts', 'export function apiStatus(): Promise<string>;\n');
    }
  }
  if (typedWeb && !typed) {
    const pkg = JSON.parse(files[path.join(plan.webDir, 'package.json')]);
    // vue-tsc and svelte-check load the TypeScript 6 compiler API. Catalog 2026-11-29.4 paired Vue with 7.0.2, which vue-tsc cannot load.
    const compilerApi = plan.frontend === 'svelte' || (plan.frontend === 'vue' && atLeast(plan.catalogVersion, '2026-11-30.1'));
    pkg.devDependencies.typescript = compilerApi ? '6.0.3' : '7.0.2';
    const tool = { vue: 'vue-tsc', svelte: 'svelte-check' }[plan.frontend];
    if (tool) pkg.devDependencies[tool] = tool === 'vue-tsc' ? '3.3.14' : '4.7.8';
    pkg.scripts.typecheck = tool === 'svelte-check' ? 'svelte-check --tsconfig ./tsconfig.json' : (tool || 'tsc') + ' --noEmit';
    pkg.scripts.build = pkg.scripts.typecheck + ' && vite build';
    write('package.json', JSON.stringify(pkg, null, 2) + '\n');
    write('tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler',
      jsx: plan.frontend === 'solid' ? 'preserve' : 'react-jsx', jsxImportSource: plan.frontend === 'solid' ? '@solidjs/web' : plan.frontend,
      allowImportingTsExtensions: true, strict: true, skipLibCheck: true, types: ['vite/client'], noEmit: true }, include: ['src'] }, null, 2) + '\n');
  }
  const css = template(modern ? 'workspace/theme.css' : 'base.css');
  let styles = (tailwind ? tailwindStyles : '') + css;
  if (profile?.theme) styles = '@import "tailwindcss";\n' + profile.theme + '\n@layer base {\n' + css + '}\n';
  if (profile?.routed) styles += '\nnav[aria-label="Pages"] { display: flex; gap: 1.25rem; padding: 1rem; }\n';
  write('src/styles.css', styles);
  for (const [file, body] of Object.entries(profile?.files ?? {})) write(file, body);

  if (plan.architecture === 'microfrontend') {
    const remote = (location, content) => { files[path.join(plan.remoteDir, location)] = content; };
    remote('package.json', packageFile(plan, 'remote', {}, {}));
    remote('index.html', template('remote-index.html'));
    remote('src/preview.js', template('remote-preview.js'));
    remote('public/remote.js', template('remote.js'));
    remote('vite.config.js', template('remote-vite.config.js'));
  }
  return files;
}
