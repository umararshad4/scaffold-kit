import { readFileSync } from 'node:fs';

const template = name => readFileSync(new URL('../templates/web/react/' + name, import.meta.url), 'utf8');
const json = value => JSON.stringify(value, null, 2) + '\n';

function dialogDemo(base, shadcn) {
  if (shadcn) {
    const trigger = base === 'base'
      ? '<DialogTrigger render={<Button />}>Open dialog</DialogTrigger>'
      : '<DialogTrigger asChild><Button>Open dialog</Button></DialogTrigger>';
    return `import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export default function ExampleDialog() {
  return (
    <Dialog>
      ${trigger}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Project details</DialogTitle>
          <DialogDescription>Press Escape to return to the trigger.</DialogDescription>
        </DialogHeader>
        <label>Project note <input /></label>
      </DialogContent>
    </Dialog>
  );
}
`;
  }
  const isBase = base === 'base';
  const backdrop = isBase ? 'Backdrop' : 'Overlay';
  const panel = isBase ? 'Popup' : 'Content';
  return `import { Dialog } from '${isBase ? '@base-ui/react/dialog' : 'radix-ui'}';
import './dialog.css';

export default function ExampleDialog() {
  return (
    <Dialog.Root>
      <Dialog.Trigger>Open dialog</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.${backdrop} className="dialog-backdrop" />
        <Dialog.${panel} className="dialog-panel">
          <Dialog.Title>Project details</Dialog.Title>
          <Dialog.Description>Press Escape to return to the trigger.</Dialog.Description>
          <label>Project note <input /></label>
          <Dialog.Close>Close</Dialog.Close>
        </Dialog.${panel}>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
`;
}

function componentGuide(plan, base, shadcn) {
  const title = base === 'base' ? 'Base UI' : 'Radix Primitives';
  const lines = ['# ' + (shadcn ? 'shadcn/ui with ' : '') + title, '',
    'Open the home page, focus **Open dialog**, and press Enter. Tab cycles inside the dialog. Escape returns focus to the trigger.',
    '', 'The example lives in `src/components/ExampleDialog.tsx`.'];
  if (shadcn) {
    const run = { npm: 'npx --yes', pnpm: 'pnpm dlx', yarn: 'yarn dlx', bun: 'bunx' }[plan.pm] ?? 'npx --yes';
    lines.push('', 'The button and dialog source in `src/components/ui/` came from the official ' + base +
      '-nova registry with shadcn CLI 4.23.1. Their MIT license is in `src/components/ui/LICENSE.txt`.',
      'Edit your color tokens in `src/styles.css`. From this web app directory, preview and add a second component:', '',
      '~~~sh', run + ' shadcn@4.23.1 add badge --dry-run', run + ' shadcn@4.23.1 add badge', '~~~', '',
      'Import `Badge` from `@/components/ui/badge`. Commit the generated component and your package-manager lockfile.');
  } else {
    const pkg = base === 'base' ? '@base-ui/react/checkbox' : 'radix-ui';
    lines.push('', 'Edit the dialog theme in `src/components/dialog.css`. To add a checkbox, import `Checkbox` from `' + pkg +
      '` and give the control an accessible name:', '', '~~~tsx',
      '<Checkbox.Root aria-label="Enable reminders"><Checkbox.Indicator>✓</Checkbox.Indicator></Checkbox.Root>', '~~~');
  }
  return lines.join('\n') + '\n';
}

export function reactProfile(plan, home, panels) {
  const files = {};
  const dependencies = {};
  const devDependencies = { typescript: '7.0.2', '@types/react': '19.3.3', '@types/react-dom': '19.3.0' };
  const compilerOptions = {
    target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], module: 'ESNext',
    moduleResolution: 'Bundler', allowImportingTsExtensions: true, jsx: 'react-jsx',
    noEmit: true, strict: true, skipLibCheck: true, types: ['vite/client'],
    paths: { '@/*': ['./src/*'] },
  };
  files['tsconfig.json'] = json({ compilerOptions, include: ['src'] });
  if (panels.length) {
    files['src/custom-elements.d.ts'] = "import type { HTMLAttributes } from 'react';\n\ndeclare module 'react' {\n  namespace JSX {\n    interface IntrinsicElements {\n" +
      panels.map(panel => `      '${panel.element}': HTMLAttributes<HTMLElement>;`).join('\n') + '\n    }\n  }\n}\n';
  }

  const routed = plan.router && plan.router !== 'none';
  if (routed) {
    if (plan.router === 'react-router') dependencies['react-router-dom'] = '7.18.7';
    else dependencies['@tanstack/react-router'] = '1.170.46';
    files['src/router.tsx'] = template(plan.router + '.tsx').replace('__HOME__', home);
  }

  const ui = reactUI(plan);
  return { files: { ...files, ...ui.files }, dependencies: { ...dependencies, ...ui.dependencies },
    devDependencies: { ...devDependencies, ...ui.devDependencies }, theme: ui.theme, routed };
}

export function reactUI(plan) {
  const files = {};
  const dependencies = {};
  const devDependencies = {};
  let theme = '';
  if (plan.ui && plan.ui !== 'none') {
    const shadcn = plan.ui.startsWith('shadcn-');
    const base = ['base-ui', 'shadcn-base'].includes(plan.ui) ? 'base' : 'radix';
    if (base === 'base') dependencies['@base-ui/react'] = '1.9.0';
    else dependencies['radix-ui'] = '1.8.1';
    files['src/components/ExampleDialog.tsx'] = dialogDemo(base, shadcn);
    files['UI.md'] = componentGuide(plan, base, shadcn);
    if (shadcn) {
      Object.assign(dependencies, { cn: '0.5.2', 'class-variance-authority': '0.7.1', 'lucide-react': '1.83.0' });
      devDependencies['tw-animate-css'] = '1.4.0';
      files['components.json'] = json({ $schema: 'https://ui.shadcn.com/schema.json', style: base + '-nova',
        rsc: false, tsx: true, tailwind: { config: '', css: 'src/styles.css', baseColor: 'neutral', cssVariables: true, prefix: '' },
        iconLibrary: 'lucide', aliases: { components: '@/components', utils: '@/lib/utils', ui: '@/components/ui', lib: '@/lib', hooks: '@/hooks' } });
      // Current registry components import cn directly. Keep the configured utils alias valid for older registry items.
      files['src/lib/utils.ts'] = "export { cn } from 'cn';\n";
      for (const name of ['button', 'dialog']) files['src/components/ui/' + name + '.tsx'] = template(base + '-' + name + '.tsx');
      files['src/components/ui/LICENSE.txt'] = template('shadcn-LICENSE.txt');
      theme = template('theme.css');
    } else files['src/components/dialog.css'] = template('dialog.css');
  }
  return { files, dependencies, devDependencies, theme };
}
