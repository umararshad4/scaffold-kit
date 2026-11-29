// The CRDT transport and remote module contract are portable. Each framework
// owns its controls, reactive state and teardown via its normal lifecycle.
export function panelComponent(plan, kind) {
  const { frontend } = plan;
  const typed = plan.language === 'typescript';
  const notes = kind === 'shared-list';
  const component = notes ? 'SharedList' : 'RemotePanel';
  const setup = notes ? "import { initialList, openSharedList, submitItem } from './shared-list.js';"
    : "import { mountRemote } from './remote-panel.js';";
  const lang = typed ? ' lang="ts"' : '';
  const sessionType = typed ? ': ReturnType<typeof openSharedList> | undefined' : '';
  const control = (submit, disabled, status, items) => [
    '<section>', '  <h2>Shared list</h2>', '  <p>Open a second tab to see changes. This browser saves the list locally.</p>',
    '  <form ' + submit + '>', '    <label>Item <input name="item" maxlength="120" required /></label>',
    '    <button type="submit" ' + disabled + '>Add item</button>', '  </form>',
    '  <ul aria-label="Shared items">' + items + '</ul>', '  <small role="status">' + status + '</small>', '</section>',
  ].join('\n');
  const remote = ref => '<section>\n  <h2>Remote panel</h2>\n  <div role="status" ' + ref + '></div>\n</section>';
  if (frontend === 'vue') {
    const script = notes ? [
      "import { ref, onMounted, onUnmounted } from 'vue';", setup,
      'const list = ref(initialList);', 'let session' + sessionType + ';',
      'onMounted(() => { session = openSharedList(next => { list.value = next; }); });',
      'onUnmounted(() => session?.close());',
    ] : [
      "import { useTemplateRef, onMounted, onUnmounted } from 'vue';", setup,
      "const target = useTemplateRef" + (typed ? '<HTMLDivElement>' : '') + "('target');",
      'let dispose' + (typed ? ': (() => void) | undefined' : '') + ';',
      'onMounted(() => { if (target.value) dispose = mountRemote(target.value); });', 'onUnmounted(() => dispose?.());',
    ];
    const markup = notes ? control('@submit.prevent="submit"', ':disabled="!list.ready"', '{{ list.message }}',
      '<li v-for="(item, i) in list.items" :key="i">{{ item }}</li>') : remote('ref="target"');
    // Vue infers Event.currentTarget as EventTarget | null in typed templates.
    if (notes) script.push('function submit(event' + (typed ? ': Event' : '') + ') {',
      '  if (event.currentTarget instanceof HTMLFormElement) submitItem(event.currentTarget, session);', '}');
    return '<script setup' + lang + '>\n' + script.join('\n') + '\n</script>\n\n<template>\n' +
      markup + '\n</template>\n';
  }
  if (frontend === 'svelte') {
    const script = notes ? [
      "import { onMount } from 'svelte';", setup, 'let list = $state(initialList);', 'let session' + sessionType + ';',
      'onMount(() => {', '  session = openSharedList(next => { list = next; });', '  return () => session?.close();', '});',
    ] : [
      "import { onMount } from 'svelte';", setup, 'let target' + (typed ? ': HTMLDivElement' : '') + ';', 'onMount(() => mountRemote(target));',
    ];
    const markup = notes ? control('onsubmit={event => { event.preventDefault(); submitItem(event.currentTarget, session); }}', 'disabled={!list.ready}',
      '{list.message}', '{#each list.items as item}<li>{item}</li>{/each}') : remote('bind:this={target}');
    return '<script' + lang + '>\n' + script.join('\n') + '\n</script>\n\n' + markup + '\n';
  }
  const solid = frontend === 'solid';
  const module = solid ? 'solid-js' : frontend === 'preact' ? 'preact/hooks' : 'react';
  const hooks = solid ? notes ? 'createSignal, onSettled' : 'onSettled' : notes ? 'useEffect, useRef, useState' : 'useEffect, useRef';
  const script = [setup, 'import { ' + hooks + " } from '" + module + "';", '', 'export default function ' + component + '() {'];
  let markup;
  if (notes) {
    script.push('  const [list, setList] = ' + (solid ? 'createSignal' : 'useState') + '(initialList);');
    if (solid) script.push('  let session' + sessionType + ';', '  onSettled(() => {',
      '    session = openSharedList(setList);', '    return () => session?.close();', '  });');
    else script.push('  const session = useRef' + (typed ? '<ReturnType<typeof openSharedList> | null>' : '') + '(null);',
      '  useEffect(() => {', '    const current = openSharedList(setList);', '    session.current = current;',
      '    return () => { current.close(); session.current = null; };', '  }, []);');
    const value = solid ? 'list()' : 'list';
    markup = control('onSubmit={event => { event.preventDefault(); submitItem(event.currentTarget, ' +
      (solid ? 'session' : 'session.current') + '); }}', 'disabled={!'+ value + '.ready}', '{' + value + '.message}',
      '{' + value + '.items.map((item' + (solid ? '' : ', i') + ') => <li' + (solid ? '' : ' key={i}') + '>{item}</li>)}');
    markup = markup.replace('maxlength="120"', (solid ? 'maxlength' : 'maxLength') + '={120}');
  } else if (solid) {
    script.push('  let target' + (typed ? '!: HTMLDivElement' : '') + ';', '  onSettled(() => mountRemote(target));');
    markup = remote('ref={target}');
  } else {
    script.push('  const target = useRef' + (typed ? '<HTMLDivElement>' : '') + '(null);',
      '  useEffect(() => { if (target.current) return mountRemote(target.current); }, []);');
    markup = remote('ref={target}');
  }
  return [...script, '  return (', ...markup.split('\n').map(line => '    ' + line), '  );', '}', ''].join('\n');
}
