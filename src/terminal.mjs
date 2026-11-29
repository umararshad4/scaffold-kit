import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { stripVTControlCharacters } from 'node:util';

export const BACK = Symbol('back');
export const CANCEL = Symbol('cancel');

const clean = value => stripVTControlCharacters(String(value)).replace(/\t/g, '    ').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const shorten = (text, width) => text.length > width ? text.slice(0, Math.max(0, width - 1)) + '…' : text;

function palette(depth) {
  const code = sequence => value => depth > 1 ? '\x1b[' + sequence + 'm' + value + '\x1b[0m' : value;
  return {
    accent: code(depth >= 8 ? '1;38;5;79' : '1;36'), bold: code('1'), quiet: code('2'), error: code('1;33'),
    added: code(depth >= 8 ? '38;5;114' : '32'), removed: code(depth >= 8 ? '38;5;210' : '31'),
    active: code(depth >= 8 ? '1;38;5;158;48;5;23' : '1;30;46'),
  };
}

function plainTerminal({ input, output, title }) {
  const rl = createInterface({ input, output, terminal: false });
  const abort = new AbortController();
  const interrupt = () => abort.abort();
  rl.on('SIGINT', interrupt);
  rl.on('close', interrupt);
  process.on('SIGINT', interrupt);
  const write = value => output.write(value + '\n');
  write('Scaffold Kit / ' + title);
  write('Type :back to return or :cancel to quit.');
  async function ask(prompt) {
    if (abort.signal.aborted) throw CANCEL;
    let text;
    try { text = (await rl.question(prompt, { signal: abort.signal })).trim(); }
    catch (error) { if (abort.signal.aborted) throw CANCEL; throw error; }
    if (text === ':cancel') throw CANCEL;
    return text === ':back' ? BACK : text;
  }
  return {
    async select({ section, title, items, selected, details }) {
      write('\n' + clean(section) + ' / ' + clean(title));
      const index = Math.max(0, items.findIndex(o => o.value === selected));
      if (details) for (const line of details(items[index].value)) write(clean(line));
      items.forEach((o, i) => write((i + 1) + '. ' + clean(o.label) + (o.hint ? ' — ' + clean(o.hint) : '')));
      while (true) {
        const value = await ask('Choice [' + (index + 1) + '] ');
        if (value === BACK) return BACK;
        if (!value) return items[index].value;
        const option = /^\d+$/.test(value) ? items[Number(value) - 1] :
          items.find(o => String(o.value).toLowerCase() === value.toLowerCase() || o.label.toLowerCase() === value.toLowerCase());
        if (option) return option.value;
        write('Choose a listed number or name.');
      }
    },
    async text({ title, initial = '', placeholder, validate }) {
      while (true) {
        const value = await ask(clean(title) + ' [' + clean(initial || placeholder) + '] ');
        if (value === BACK) return BACK;
        const answer = value || initial || placeholder;
        try { validate(answer); return answer; } catch (error) { write(clean(error.message)); }
      }
    },
    async read({ title, lines }) {
      write('\n' + clean(title));
      for (const line of lines) write(clean(line));
      await ask('Enter to return ');
      return BACK;
    },
    status({ section, title }) { write('\n' + clean(section) + ' / ' + clean(title)); },
    close() { process.off('SIGINT', interrupt); rl.close(); },
  };
}

// Keep the interactive session on the alternate screen; every frame is composed before one write.
export function openTerminal({ title, input = process.stdin, output = process.stdout }) {
  if (!input.isTTY || !output.isTTY) throw Error('This interactive command needs a terminal. Pass flags or --yes in scripts.');
  if (process.env.TERM === 'dumb') return plainTerminal({ input, output, title });
  const paint = palette(process.env.NO_COLOR === undefined ? (output.getColorDepth?.() ?? 4) : 1);
  const wasRaw = !!input.isRaw;
  let screen;
  let closed = false;
  let interrupted = false;
  let keyHandler;
  let rejectPrompt;
  let viewport = 1;
  let previousRows;

  function present(rows) {
    if (!previousRows) {
      output.write('\x1b[H' + rows.map(row => row + '\x1b[K').join('\r\n') + '\x1b[J');
    } else {
      let update = '';
      for (let i = 0; i < Math.max(rows.length, previousRows.length); i++) {
        if (rows[i] !== previousRows[i]) update += '\x1b[' + (i + 1) + ';1H' + (rows[i] || '') + '\x1b[K';
      }
      if (update) output.write(update);
    }
    previousRows = rows;
  }

  function redraw() { previousRows = undefined; draw(); }
  function diffStyle(text) {
    if (text.startsWith('+')) return paint.added;
    if (text.startsWith('-')) return paint.removed;
    if (text.startsWith('@@')) return paint.accent;
    if (text.startsWith('diff --git') || text.startsWith('index ')) return paint.quiet;
  }

  function draw() {
    if (!screen || closed) return;
    const width = Math.max(1, Math.min((output.columns || 80) - 1, 112));
    const height = Math.max(1, output.rows || 24);
    const margin = width > 50 ? 3 : 1;
    const inner = Math.max(1, width - margin * 2);
    const gap = ' '.repeat(margin);
    const line = (value = '', style = s => s) => gap + style(shorten(clean(value), inner));
    const wide = inner >= 72 && screen.kind === 'select' && screen.spec.details;
    const spec = screen.spec;
    const tall = height >= 16;
    const header = [];
    if (height >= 8) {
      const brand = '▰  Scaffold Kit';
      const section = shorten(title, Math.max(0, inner - brand.length - 3));
      const spacing = ' '.repeat(Math.max(1, inner - brand.length - section.length));
      header.push(inner >= 32 ? gap + paint.accent(brand) + spacing + paint.quiet(section) : line(brand, paint.accent));
      if (tall) header.push(line('─'.repeat(inner), paint.quiet));
    }
    if (height >= 10) header.push(line(spec.section || '', paint.quiet));
    header.push(line(spec.title, paint.bold));
    if (tall) header.push('');
    if (screen.kind === 'status') {
      present(header);
      return;
    }
    const foot = [];
    const hint = screen.kind === 'select' ? screen.options[screen.index]?.hint : spec.hint;
    if (screen.error || hint) foot.push(line(screen.error || hint, screen.error ? paint.error : x => x));
    if (tall) foot.push(line('─'.repeat(inner), paint.quiet));
    const filtering = screen.kind === 'select' && screen.search !== null;
    const keys = filtering ? 'Type to filter · ↑↓ move · Enter select · Esc clear · Ctrl+C cancel'
      : screen.kind === 'text' ? 'Enter continue · Shift+Tab back · Esc cancel'
      : screen.kind === 'read' ? '↑↓ scroll · PgUp/PgDn page · Enter back · Esc cancel'
      : '↑↓ move · Enter select · ← back' + (spec.searchable ? ' · / find' : '') + ' · Esc cancel';
    const shortKeys = filtering ? '↑↓  ↵ pick  Esc clear' : screen.kind === 'text' ? '↵ next  ⇧⇥ back  Esc quit' :
      screen.kind === 'read' ? '↑↓ scroll  ↵ back  Esc quit' : '↑↓  ↵ pick  ← back  Esc quit';
    foot.push(line(keys.length <= inner ? keys : shortKeys, paint.quiet));
    const body = [];
    if (screen.search !== null && screen.search !== undefined) body.push(line('Find  / ' + screen.search + '▏', paint.accent));
    if (screen.kind === 'select' && spec.details && !wide && height >= 11) {
      const details = screen.options.length ? spec.details(screen.options[screen.index].value) ?? [] : [];
      // On small screens prioritize the action and show the preview in a compact inline block.
      const count = Math.min(details.length, height >= 20 ? 6 : 2);
      for (const row of details.slice(0, count)) body.push(line(row, paint.quiet));
      if (count && tall) body.push('');
    }
    viewport = Math.max(1, height - header.length - foot.length - body.length - 1);
    if (screen.kind === 'select') {
      const listWidth = wide ? Math.floor(inner * 0.52) : inner;
      const side = wide && screen.options.length ? spec.details(screen.options[screen.index].value) ?? [] : [];
      screen.offset = clamp(screen.offset, Math.max(0, screen.index - viewport + 1), screen.index);
      const visible = screen.options.slice(screen.offset, screen.offset + viewport);
      const count = Math.min(viewport, Math.max(visible.length, side.length, 1));
      for (let i = 0; i < count; i++) {
        const option = visible[i];
        const active = !!option && i + screen.offset === screen.index;
        const name = option ? (active ? '› ' : '  ') + clean(option.label) :
          (!visible.length && !i ? 'No matches' : '');
        const left = shorten(name, listWidth).padEnd(listWidth);
        let row = gap + (active ? paint.active(left) : left);
        if (wide) {
          const right = shorten(clean(side[i] || ''), inner - listWidth - 3);
          row += paint.quiet(' │ ') + (i === 0 ? paint.accent(right) : right);
        }
        body.push(row);
      }
      if (visible.length < screen.options.length && tall && body.length < viewport) {
        body.push(line((screen.index + 1) + ' / ' + screen.options.length, paint.quiet));
      }
    } else if (screen.kind === 'text') {
      const value = screen.value;
      const maxLength = Math.max(1, inner - 4);
      const start = Math.max(0, screen.caret - maxLength + 1);
      const display = value ? value.slice(start, screen.caret) + '▏' + value.slice(screen.caret) : '▏' + spec.placeholder;
      body.push(line('› ' + display, value ? paint.bold : paint.quiet));
    } else {
      // Reflow on resize once, so scrolling even a long diff only paints the visible rows.
      if (screen.wrapWidth !== inner) {
        const wrap = new RegExp('.{1,' + inner + '}', 'gu');
        screen.wrapped = spec.lines.flatMap(value => {
          const text = clean(value);
          const style = spec.format === 'diff' ? diffStyle(text) : undefined;
          return (text.match(wrap) ?? ['']).map(part => line(part, style));
        });
        screen.wrapWidth = inner;
      }
      screen.limit = Math.max(0, screen.wrapped.length - viewport);
      screen.offset = clamp(screen.offset, 0, screen.limit);
      body.push(...screen.wrapped.slice(screen.offset, screen.offset + viewport));
    }
    const frame = [...header, ...body];
    // Anchor the keys under the contents in taller terminals without overflowing on resize.
    if (height >= 12) while (frame.length < Math.min(23, height) - foot.length - 1) frame.push('');
    const rows = [...frame.slice(0, Math.max(0, height - foot.length)), ...foot].slice(0, height);
    present(rows);
  }

  function interrupt() {
    interrupted = true;
    rejectPrompt?.(CANCEL);
  }
  function onKey(text, key = {}) {
    if (key.name === 'escape' && screen?.kind === 'select' && screen.search !== null) {
      const selected = screen.options[screen.index]?.value ?? screen.spec.selected;
      screen.search = null;
      screen.options = screen.spec.items;
      screen.index = Math.max(0, screen.options.findIndex(item => item.value === selected));
      screen.offset = 0;
      draw();
      return;
    }
    if (key.name === 'escape' || (key.ctrl && ['c', 'd'].includes(key.name))) return interrupt();
    try { keyHandler?.(text, key); } catch (error) { rejectPrompt?.(error); }
  }
  function close() {
    if (closed) return;
    closed = true;
    process.off('exit', close);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    input.off('keypress', onKey);
    input.off('end', interrupt);
    output.off('resize', redraw);
    if (!input.destroyed) input.setRawMode(wasRaw);
    // The CLI owns stdin during the wizard. Release it so a non-reading caller can exit.
    input.pause();
    output.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  }
  // Pass the public escape sequence timeout used by readline's key decoder.
  emitKeypressEvents(input, { escapeCodeTimeout: 65 });
  input.setRawMode(true);
  input.on('keypress', onKey);
  input.on('end', interrupt);
  output.on('resize', redraw);
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  process.once('exit', close);
  input.resume();
  output.write('\x1b[?1049h\x1b[?25l');

  function prompt(state, handle) {
    if (closed || interrupted) return Promise.reject(CANCEL);
    screen = state;
    return new Promise((resolve, reject) => {
      rejectPrompt = reject;
      keyHandler = (text, key) => {
        if ((key.name === 'tab' && key.shift) || (key.name === 'left' && state.kind !== 'text')) {
          resolve(BACK);
        } else handle(text || '', key, resolve);
      };
      redraw();
    }).finally(() => { screen = keyHandler = rejectPrompt = undefined; });
  }

  return {
    select(spec) {
      if (!spec.items.length) throw Error('An interactive menu requires a choice.');
      const state = { spec, kind: 'select', options: spec.items, index: Math.max(0, spec.items.findIndex(o => o.value === spec.selected)), offset: 0, search: null };
      return prompt(state, (text, key, resolve) => {
        if (key.name === 'return' || key.name === 'enter') {
          if (state.options.length) resolve(state.options[state.index].value);
          return;
        }
        if (key.name === 'up' || key.name === 'down') {
          const delta = key.name === 'up' ? -1 : 1;
          state.index = state.options.length ? (state.index + delta + state.options.length) % state.options.length : 0;
        } else if (key.name === 'home' || key.name === 'end') {
          state.index = key.name === 'home' ? 0 : Math.max(0, state.options.length - 1);
        } else if (key.name === 'pageup' || key.name === 'pagedown') {
          state.index = clamp(state.index + (key.name === 'pageup' ? -viewport : viewport), 0, Math.max(0, state.options.length - 1));
        } else if (spec.searchable && state.search === null && text === '/') {
          state.search = '';
        } else if (state.search !== null) {
          if (key.name === 'backspace') state.search = state.search.slice(0, -1);
          else if (!key.ctrl && !key.meta && text && clean(text) === text) state.search += text;
          else return;
          const query = state.search.toLowerCase();
          state.options = spec.items.filter(o => (o.value + ' ' + o.label + ' ' + (o.keywords ?? '')).toLowerCase().includes(query));
          state.index = state.offset = 0;
        } else return;
        draw();
      });
    },
    text(spec) {
      const initial = spec.initial || '';
      const state = { spec, kind: 'text', value: initial, caret: initial.length, error: '' };
      return prompt(state, (text, key, resolve) => {
        if (key.name === 'return' || key.name === 'enter') {
          const answer = state.value.trim() || spec.placeholder;
          try { spec.validate(answer); resolve(answer); } catch (error) { state.error = error.message; draw(); }
          return;
        }
        if (key.name === 'backspace' && state.caret) {
          state.value = state.value.slice(0, state.caret - 1) + state.value.slice(state.caret);
          state.caret--;
        } else if (key.name === 'delete') {
          state.value = state.value.slice(0, state.caret) + state.value.slice(state.caret + 1);
        } else if (key.name === 'left') state.caret = Math.max(0, state.caret - 1);
        else if (key.name === 'right') state.caret = Math.min(state.value.length, state.caret + 1);
        else if (key.name === 'home' || (key.ctrl && key.name === 'a')) state.caret = 0;
        else if (key.name === 'end' || (key.ctrl && key.name === 'e')) state.caret = state.value.length;
        else if (key.ctrl && key.name === 'u') { state.value = ''; state.caret = 0; }
        else if (!key.ctrl && !key.meta && text && clean(text) === text) {
          state.value = state.value.slice(0, state.caret) + text + state.value.slice(state.caret);
          state.caret += text.length;
        } else return;
        state.error = '';
        draw();
      });
    },
    read(spec) {
      const state = { spec, kind: 'read', offset: 0, limit: 0 };
      return prompt(state, (_text, key, resolve) => {
        if (key.name === 'return' || key.name === 'enter') return resolve(BACK);
        const delta = { up: -1, down: 1, pageup: -viewport, pagedown: viewport, home: -Infinity, end: Infinity }[key.name];
        if (delta === undefined) return;
        state.offset = clamp(state.offset + delta, 0, state.limit);
        draw();
      });
    },
    status(spec) { screen = { kind: 'status', spec }; redraw(); },
    close,
  };
}
