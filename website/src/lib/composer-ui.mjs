import { resolvePlan } from '../../../src/catalog.mjs';
import { changeSetting, examples, queryFor, readShared, runnerCommand, starter } from './compose.mjs';

function tree(files) {
  const root = new Map();
  for (const { path } of files) {
    let current = root;
    const parts = path.split('/');
    for (const [i, part] of parts.entries()) {
      if (!current.has(part)) current.set(part, i === parts.length - 1 ? null : new Map());
      current = current.get(part);
    }
  }
  function list(entries, depth) {
    const ul = document.createElement('ul');
    for (const [part, children] of entries) {
      const li = document.createElement('li');
      if (children) {
        const details = document.createElement('details');
        const label = document.createElement('summary');
        label.textContent = part + '/';
        details.open = depth === 0 && ['apps','src'].includes(part);
        details.append(label, list(children, depth + 1)); li.append(details);
      } else li.textContent = part;
      ul.append(li);
    }
    return ul;
  }
  return list(root, 0);
}

// Add or remove one extra. include=true always adds, to test whether it is available.
const toggled = (list, value, include = false) => include || !list.includes(value) ? [...new Set([...list, value])] : list.filter(v => v !== value);

async function fetchPlan(stack, signal) {
  const response = await fetch('/api/plan?' + queryFor(stack), { signal });
  if (!response.ok) throw Error('The file preview could not load.');
  return response.json();
}

class Composer extends HTMLElement {
  connectedCallback() {
    const get = s => this.querySelector(s);
    const buttons = key => [...this.querySelectorAll('button[' + key + ']')];
    const names = JSON.parse(this.dataset.labels);
    const notice = get('[data-notice]');
    const status = get('[data-status]');
    const baseline = resolvePlan(starter).stack;
    let stack;
    try { stack = readShared(location.search); }
    catch (error) { stack = baseline; notice.textContent = 'Shared recipe: ' + error.message + ' Showing the starter.'; }
    let plan, basePlan, pending, view = 'files';
    const paintPreview = () => {
      if (!plan) return;
      const list = get('[data-files]');
      list.setAttribute('aria-label', view === 'files' ? 'Generated file tree' : 'Changes from starter');
      if (view === 'files') list.replaceChildren(tree(plan.files));
      else {
        const settings = Object.keys({...basePlan.stack,...plan.stack}).filter(key => basePlan.stack[key] !== plan.stack[key]);
        const old = new Map(basePlan.files.map(f => [f.path, f.hash]));
        const changes = [];
        for (const {path, hash} of plan.files) {
          if (!old.has(path)) changes.push('Added    ' + path);
          else if (old.get(path) !== hash) changes.push('Changed  ' + path);
          old.delete(path);
        }
        for (const path of old.keys()) changes.push('Removed  ' + path);
        list.replaceChildren();
        if (settings.length) {
          const heading = document.createElement('strong');
          heading.textContent = 'Recipe changes';
          list.append(heading);
          for (const key of settings) {
            const line = document.createElement('div');
            line.textContent = key + ': ' + (basePlan.stack[key] ?? 'unset') + ' → ' + (plan.stack[key] ?? 'unset');
            list.append(line);
          }
        }
        if (changes.length) {
          const heading = document.createElement('strong');
          heading.textContent = 'File changes';
          list.append(heading, ...changes.map(line => Object.assign(document.createElement('div'), { textContent: line })));
        }
        if (!changes.length) list.textContent = 'Matches the React + Python starter.';
      }
    };
    const refresh = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller; plan = undefined;
      get('[data-files]').replaceChildren(); get('[data-retry]').hidden = true;
      get('[data-command]').textContent = runnerCommand(stack);
      const nameInput = get('#project-name');
      nameInput.value = stack.name;
      nameInput.removeAttribute('aria-invalid');
      get('.terminal-prompt').textContent = '❯ scaffold-kit plan ' + stack.name;
      const summarize = {
        frontend: names[stack.frontend], backend: stack.backend === 'none' ? 'None' :
          names[stack.backend] + ' / ' + (stack.backend === 'fastapi' ? 'Python' : names[stack.runtime]),
        pm: [names[stack.pm], stack.backend === 'fastapi' && 'uv'].filter(Boolean).join(' + '),
        database: [names[stack.database], stack.orm !== 'none' && names[stack.orm]].filter(Boolean).join(' / '),
      };
      for (const label of this.querySelectorAll('[data-summary]')) label.textContent = summarize[label.dataset.summary];
      for (const button of buttons('data-example')) button.setAttribute('aria-pressed',String(queryFor(resolvePlan(examples[button.dataset.example]).stack).toString() === queryFor(stack).toString()));
      for (const button of buttons('data-value')) {
        const set = button.closest('fieldset');
        const key = set.dataset.field;
        const raw = button.dataset.value;
        const multi = set.hasAttribute('data-multi');
        button.setAttribute('aria-pressed', String(multi ? stack.extras.includes(raw) : String(stack[key]) === raw));
        try { changeSetting(stack, key, multi ? toggled(stack.extras, raw, true) : key === 'ci' ? raw === 'true' : raw); button.removeAttribute('aria-disabled'); button.removeAttribute('title'); }
        catch (e) { button.setAttribute('aria-disabled', 'true'); button.title = e.message; }
      }
      status.textContent = 'Checking the recipe…';
      get('[data-count]').textContent = 'Inspecting files…';
      try {
        const current = await fetchPlan(stack, controller.signal);
        const base = basePlan ?? (queryFor(stack).toString() === queryFor(baseline).toString() ? current : await fetchPlan(baseline, controller.signal));
        if (controller.signal.aborted) return;
        plan = current; basePlan = base;
        get('[data-count]').textContent = plan.files.length + ' files planned';
        status.textContent = plan.files.length + ' generated files · Preview only';
        paintPreview();
      } catch (error) {
        if (controller.signal.aborted) return;
        status.textContent = 'File preview unavailable. You can still copy the command.';
        get('[data-count]').textContent = 'Preview unavailable'; get('[data-retry]').hidden = false;
      }
    };
    const select = (next, message) => {
      stack = next; notice.textContent = message;
      const url = new URL(location.href); url.search = queryFor(stack);
      history.replaceState(null, '', url); refresh();
    };
    get('[data-name-form]').onsubmit = event => {
      event.preventDefault();
      const input = get('#project-name');
      try { select(resolvePlan({...stack, name:input.value.trim()}).stack, 'Project directory updated.'); }
      catch (error) { input.setAttribute('aria-invalid','true'); notice.textContent = error.message; input.focus(); }
    };
    this.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const { part, example, value, copy } = b.dataset;
      if (part) {
        for (const tab of buttons('data-part')) tab.setAttribute('aria-pressed',String(tab===b));
        for (const section of this.querySelectorAll('[data-section]')) section.hidden = section.dataset.section !== part;
      } else if (example) select(resolvePlan(examples[example]).stack, 'Loaded ' + b.textContent + '.');
      else if (value !== undefined) {
        const set = b.closest('fieldset');
        const key = set.dataset.field;
        if (b.getAttribute('aria-disabled') === 'true') { notice.textContent = b.title; return; }
        const next = changeSetting(stack,key,set.hasAttribute('data-multi')?toggled(stack.extras,value):key==='ci'?value==='true':value);
        const adjustments = Object.keys({...stack,...next}).filter(k => k!==key && String(stack[k])!==String(next[k]));
        select(next, adjustments.length ? 'Also updated ' + adjustments.join(', ') + ' for compatibility.' : '');
      } else if (b.dataset.view) {
        view = b.dataset.view; for (const tab of buttons('data-view')) tab.setAttribute('aria-pressed', String(tab===b));
        paintPreview();
      } else if (b.hasAttribute('data-retry')) refresh();
      else if (copy) {
        const url = new URL(location.href); url.search = queryFor(stack); url.hash = 'composer';
        const text = copy === 'link' ? url.href : copy === 'install' ? get('.install-bar code').textContent : runnerCommand(stack);
        try {
          await navigator.clipboard.writeText(text);
          const original = b.dataset.original ??= b.innerHTML;
          const label = b.dataset.copyLabel ??= b.getAttribute('aria-label') ?? '';
          b.textContent = 'Copied'; b.setAttribute('aria-label','Copied');
          setTimeout(() => {
            if (b.textContent !== 'Copied') return;
            b.innerHTML = original;
            if (label) b.setAttribute('aria-label', label);
            else b.removeAttribute('aria-label');
          }, 1600);
        } catch {
          if (copy === 'link') { history.replaceState(null,'',url); notice.textContent='Copy this page address to share your recipe.'; }
          else {
            const range=document.createRange();range.selectNodeContents(get(copy==='install'?'.install-bar code':'[data-command]'));
            const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);notice.textContent='Command selected. Use your copy shortcut.';
          }
        }
      }
    };
    refresh();
    this.cleanup = () => pending?.abort();
  }
  disconnectedCallback() { this.cleanup?.(); }
}
if (!customElements.get('kit-composer')) customElements.define('kit-composer',Composer);
