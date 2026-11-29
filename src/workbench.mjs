import { posix as path } from 'node:path';

function indent(lines, spaces = 2) {
  const prefix = ' '.repeat(spaces);
  return lines.map(line => prefix + line);
}

function view(plan, panels, checklist, health) {
  const sections = [
    '<header>', '  <h1>' + plan.name + '</h1>',
    '  <p>' + plan.frontend + ' · ' + (plan.hasApi ? plan.backend + ' API' : 'Web workspace') + '</p>', '</header>',
    '<section>', '  <h2>Launch checklist</h2>', ...indent(checklist), '</section>',
  ];
  if (plan.hasApi) sections.push('<section>', '  <h2>API connection</h2>', ...indent(health), '</section>');
  if (plan.ui && plan.ui !== 'none') sections.push('<section>', '  <h2>Components</h2>', '  <ExampleDialog />', '</section>');
  for (const panel of panels) sections.push('<' + panel.name + ' />');
  return ['<main>', ...indent(sections), '</main>'];
}

export function workspaceView(plan, file, panels) {
  const shared = file.startsWith('pages/') ? '../' : '../../';
  const imports = ["import { loadChecklist, toggleItem } from '" + shared + "checklist.js';"];
  if (plan.hasApi) imports.push("import { apiStatus } from '" + shared + "health.js';");
  if (plan.ui && plan.ui !== 'none') imports.push("import ExampleDialog from '@/components/ExampleDialog';");
  for (const panel of panels) {
    imports.push("import " + panel.name + " from '" + path.relative(path.dirname(file), panel.component) + "';");
  }

  const lang = plan.language === 'typescript' ? ' lang="ts"' : '';
  if (plan.frontend === 'vue') {
    const script = [
      '<script setup' + lang + '>', "import { " + (plan.hasApi ? 'onMounted, ' : '') + "ref } from 'vue';", ...imports,
      '', 'const items = ref(loadChecklist());',
    ];
    if (plan.hasApi) script.push("const status = ref('Checking connection…');", 'async function check() {',
      "  status.value = 'Checking connection…';", '  status.value = await apiStatus();', '}', 'onMounted(check);');
    const content = view(plan, panels, [
      '<label v-for="(item, i) in items" :key="item.label">',
      '  <input type="checkbox" :checked="item.done" @change="items = toggleItem(items, i)" />',
      '  {{ item.label }}', '</label>',
    ], ['<p role="status">{{ status }}</p>', '<button type="button" :disabled="status === \'Checking connection…\'" @click="check">Check connection</button>']);
    return [...script, '</script>', '', '<template>', ...indent(content), '</template>', ''].join('\n');
  }
  if (plan.frontend === 'svelte') {
    const script = ['<script' + lang + '>', ...(plan.hasApi ? ["import { onMount } from 'svelte';"] : []),
      ...imports, '', 'let items = $state(loadChecklist());'];
    if (plan.hasApi) script.push("let status = $state('Checking connection…');", 'async function check() {',
      "  status = 'Checking connection…';", '  status = await apiStatus();', '}', 'onMount(() => { void check(); });');
    const content = view(plan, panels, [
      '{#each items as item, i (item.label)}', '  <label>',
      '    <input type="checkbox" checked={item.done} onchange={() => { items = toggleItem(items, i); }} />',
      '    {item.label}', '  </label>', '{/each}',
    ], ['<p role="status">{status}</p>', '<button type="button" disabled={status === \'Checking connection…\'} onclick={check}>Check connection</button>']);
    return [...script, '</script>', '', ...content, ''].join('\n');
  }

  const solid = plan.frontend === 'solid';
  const state = solid ? 'createSignal' : 'useState';
  const mount = solid ? 'onSettled' : 'useEffect';
  const library = solid ? 'solid-js' : plan.frontend === 'preact' ? 'preact/hooks' : 'react';
  const items = solid ? 'items()' : 'items';
  const status = solid ? 'status()' : 'status';
  const script = ["import { " + [state, ...(plan.hasApi ? [mount] : [])].join(', ') + " } from '" + library + "';",
    ...imports, '', 'export default function Home() {',
    '  const [items, setItems] = ' + state + '(' + (solid ? 'loadChecklist()' : 'loadChecklist') + ');'];
  if (plan.hasApi) script.push('  const [status, setStatus] = ' + state + "('Checking connection…');",
    '  async function check() {', "    setStatus('Checking connection…');", '    setStatus(await apiStatus());', '  }',
    '  ' + mount + '(() => {',
    '    let active = true;', '    void apiStatus().then(value => { if (active) setStatus(value); });',
    '    return () => { active = false; };', '  }' + (solid ? '' : ', []') + ');');
  const content = view(plan, panels, [
    '{' + items + '.map((item, i) => (', '  <label' + (solid ? '' : ' key={item.label}') + '>',
    '    <input type="checkbox" checked={item.done} onChange={() => setItems(toggleItem(' + items + ', i))} />',
    '    {item.label}', '  </label>', '))}',
  ], ['<p role="status">{' + status + '}</p>', '<button type="button" disabled={' + status + ' === \'Checking connection…\'} onClick={check}>Check connection</button>']);
  return [...script, '', '  return (', ...indent(content, 4), '  );', '}', ''].join('\n');
}
