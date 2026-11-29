// The browser keeps this project checklist between visits.
const storageKey = '__PROJECT__:checklist';
const defaults = [
  { label: 'Run the development server', done: true },
  { label: 'Build the project', done: false },
  { label: 'Review the generated guide', done: false },
];

export function loadChecklist() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (Array.isArray(saved) && saved.every(item => typeof item?.label === 'string' && typeof item.done === 'boolean')) return saved;
  } catch { /* Storage is optional. */ }
  return defaults.map(item => ({ ...item }));
}

export function toggleItem(items, index) {
  const next = items.map((item, i) => i === index ? { ...item, done: !item.done } : item);
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep in-memory edits. */ }
  return next;
}
