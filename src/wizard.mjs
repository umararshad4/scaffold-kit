import { createInterface } from 'node:readline/promises';
import { choices, validateName } from './catalog.mjs';

export async function wizard({ askName, checkName }) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('The wizard needs a terminal. Pass flags or --yes in scripts.');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  rl.once('SIGINT', () => controller.abort());
  async function pick(label, list, fallback) {
    while (true) {
      const display = list.map((item, i) => (i + 1) + '=' + item).join('  ');
      const raw = (await rl.question(label + ' (' + display + ') [' + fallback + '] ', { signal: controller.signal })).trim();
      if (!raw) return fallback;
      const value = /^\d+$/.test(raw) ? list[Number(raw) - 1] : raw.toLowerCase();
      if (list.includes(value)) return value;
      console.log('Choose a listed number or name.');
    }
  }
  try {
    let name;
    if (askName) {
      while (true) {
        const answer = (await rl.question('Project name [my-app] ', { signal: controller.signal })).trim() || 'my-app';
        try { name = validateName(answer); checkName(name); break; }
        catch (error) { console.log(error.message); }
      }
    }
    const mode = await pick('What are you building?', choices.mode, 'fullstack');
    const recipe = { mode, ...(name && { name }) };
    if (mode !== 'backend') recipe.frontend = await pick('Web framework', choices.frontend.slice(0, -1), 'react');
    if (mode !== 'frontend') recipe.backend = await pick('API framework', choices.backend.slice(0, -1), 'fastify');
    const standalonePython = mode === 'backend' && recipe.backend === 'fastapi';
    if (!standalonePython) recipe.pm = await pick('Package manager', choices.pm, 'npm');
    if (await pick('Customize architecture, data, styling or delivery?', ['yes', 'no'], 'no') === 'no') return recipe;
    const layouts = mode === 'fullstack' ? ['workspace', 'microfrontend'] : mode === 'backend' ? ['single', 'workspace'] : choices.architecture;
    if (!standalonePython) recipe.architecture = await pick('Project layout', layouts, layouts[0]);
    recipe.structure = await pick('Folder structure', choices.structure, 'feature');
    if (mode !== 'backend') {
      recipe.style = await pick('Styling', ['css', 'tailwind'], 'css');
      recipe.sync = await pick('Browser sync', choices.sync, 'none');
    }
    if (mode !== 'frontend') {
      recipe.database = await pick('Database', choices.database, 'none');
      const orm = recipe.backend === 'fastapi' && recipe.database !== 'none' ? 'sqlalchemy' : recipe.backend !== 'fastapi' && recipe.database === 'postgres' ? 'drizzle' : null;
      if (orm) recipe.orm = await pick('Database mapping', ['none', orm], 'none');
      recipe.auth = await pick('API authentication', choices.auth, 'none');
    }
    if (recipe.architecture !== 'microfrontend') {
      const targets = ['none', 'docker'];
      if (mode === 'frontend') targets.push('netlify');
      if (mode === 'backend' && recipe.database !== 'sqlite') targets.push('render');
      recipe.deploy = await pick('Deployment files', targets, 'none');
    }
    recipe.ci = await pick('Generate GitHub Actions checks?', ['yes', 'no'], 'no') === 'yes';
    return recipe;
  } finally { rl.close(); }
}
