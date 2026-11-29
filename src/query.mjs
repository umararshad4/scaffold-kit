import { posix as path } from 'node:path';

// TanStack Query adapters pinned to releases older than two weeks at catalog 2026-11-30.1.
const adapters = {
  react: { package: '@tanstack/react-query', version: '5.107.1' },
  preact: { package: '@tanstack/preact-query', version: '5.107.1' },
  vue: { package: '@tanstack/vue-query', version: '5.107.1' },
  svelte: { package: '@tanstack/svelte-query', version: '6.4.1' },
};

export const queryWelcome = { message: 'Loaded /welcome.json through TanStack Query. Replace it with your API.' };

function queriesModule(plan, pkg) {
  const source = plan.hasApi
    ? ["  const response = await fetch(new URL('/api/health', import.meta.env.VITE_API_ORIGIN || location.origin), { signal });",
      "  if (!response.ok) throw Error('API returned HTTP ' + response.status);",
      '  const data = await response.json();',
      "  return { message: 'Connected to ' + data.framework + '.' };"]
    : ["  const response = await fetch(new URL('welcome.json', location.origin + import.meta.env.BASE_URL), { signal });",
      "  if (!response.ok) throw Error('Request failed with HTTP ' + response.status);",
      '  return response.json();'];
  return [
    "import { QueryClient } from '" + pkg + "';", '',
    '// One client per browser tab. Queries share its cache, retries and refetch rules.',
    'export const queryClient = new QueryClient({',
    '  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },', '});', '',
    '// Keep query keys and fetchers together so components and prefetching reuse them.',
    'export const statusQuery = {', "  queryKey: ['status'],", '  queryFn: fetchStatus,', '};', '',
    'async function fetchStatus({ signal }) {', ...source, '}', '',
  ].join('\n');
}

const declarations = pkg => [
  "import type { QueryClient } from '" + pkg + "';", '',
  'export interface StatusResult { message: string }',
  'export const queryClient: QueryClient;',
  "export const statusQuery: { queryKey: readonly ['status']; queryFn: (context: { signal: AbortSignal }) => Promise<StatusResult> };", '',
].join('\n');

function panel(plan, pkg, queries) {
  const status = (pending, error, data) => pending + " ? 'Loading…' : " + error + " ? 'Request failed: ' + " + error + '.message : ' + data;
  if (plan.frontend === 'vue') return [
    '<script setup' + (plan.language === 'typescript' ? ' lang="ts"' : '') + '>',
    "import { useQuery } from '" + pkg + "';", "import { statusQuery } from '" + queries + "';", '',
    'const { data, error, isPending, isFetching, refetch } = useQuery(statusQuery);', '</script>', '',
    '<template>', '  <section>', '    <h2>Server state</h2>',
    '    <p role="status">{{ ' + status('isPending', 'error', 'data?.message') + ' }}</p>',
    '    <button type="button" :disabled="isFetching" @click="refetch()">Refetch</button>', '  </section>', '</template>', '',
  ].join('\n');
  if (plan.frontend === 'svelte') return [
    '<script' + (plan.language === 'typescript' ? ' lang="ts"' : '') + '>',
    "import { createQuery } from '" + pkg + "';", "import { queryClient, statusQuery } from '" + queries + "';", '',
    'const query = createQuery(() => statusQuery, () => queryClient);', '</script>', '',
    '<section>', '  <h2>Server state</h2>',
    '  <p role="status">{' + status('query.isPending', 'query.error', 'query.data?.message') + '}</p>',
    '  <button type="button" disabled={query.isFetching} onclick={() => query.refetch()}>Refetch</button>', '</section>', '',
  ].join('\n');
  return [
    "import { useQuery } from '" + pkg + "';", "import { statusQuery } from '" + queries + "';", '',
    'export default function QueryPanel() {',
    '  const { data, error, isPending, isFetching, refetch } = useQuery(statusQuery);', '  return (', '    <section>',
    '      <h2>Server state</h2>',
    '      <p role="status">{' + status('isPending', 'error', 'data?.message') + '}</p>',
    '      <button type="button" disabled={isFetching} onClick={() => void refetch()}>Refetch</button>',
    '    </section>', '  );', '}', '',
  ].join('\n');
}

// Returns the files, dependencies and entry changes for a modern workspace home.
export function queryProfile(plan, home, typed) {
  if (plan.query !== 'tanstack-query') return undefined;
  const adapter = adapters[plan.frontend];
  if (!adapter) throw Error('TanStack Query is not available for ' + plan.frontend + '.');
  const extension = home.split('.').at(-1);
  const component = (plan.structure === 'feature' ? 'features/data/' : 'components/') + 'QueryPanel.' + extension;
  let queries = path.relative(path.dirname(component), 'queries.js');
  if (!queries.startsWith('.')) queries = './' + queries;
  const files = { 'src/queries.js': queriesModule(plan, adapter.package), ['src/' + component]: panel(plan, adapter.package, queries) };
  if (typed) files['src/queries.d.ts'] = declarations(adapter.package);
  if (!plan.hasApi) files['public/welcome.json'] = JSON.stringify(queryWelcome, null, 2) + '\n';
  const provider = plan.frontend === 'vue'
    ? { imports: ["import { VueQueryPlugin } from '@tanstack/vue-query';", "import { queryClient } from './queries.js';"],
      mount: mount => mount.replace('createApp(Home).mount', 'createApp(Home).use(VueQueryPlugin, { queryClient }).mount') }
    : plan.frontend === 'svelte' ? { imports: [], mount: mount => mount }
      : { imports: ["import { QueryClientProvider } from '" + adapter.package + "';", "import { queryClient } from './queries.js';"],
        mount: mount => mount.replace(/<(Home|AppRouter) \/>/, '<QueryClientProvider client={queryClient}><$1 /></QueryClientProvider>') };
  return { panel: { name: 'QueryPanel', component }, files, dependencies: { [adapter.package]: adapter.version }, ...provider };
}

export function queryGuideLines(plan) {
  if (plan.query !== 'tanstack-query') return [];
  const dir = (plan.webDir ? plan.webDir + '/' : '') + 'src/';
  return ['## Server state with TanStack Query', '',
    'The web app creates one QueryClient in `' + dir + 'queries.js` and registers it with the app. ' +
      'The Server state panel reads `' + (plan.hasApi ? '/api/health' : '/welcome.json') + '` through `statusQuery` and caches the result for 30 seconds. ' +
      'Add a query by exporting another `{ queryKey, queryFn }` object next to it and calling the framework hook from a component. ' +
      'Use `queryClient.invalidateQueries({ queryKey })` after a mutation to refetch. [TanStack Query docs](https://tanstack.com/query/latest/docs/framework/' + plan.frontend + '/overview)', ''];
}
