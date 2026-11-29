import { loadChecklist, toggleItem } from '__SHARED__checklist.js';
__HEALTH_IMPORT__
export default function Home(root) {
  root.innerHTML = `<main>
    <header>
      <h1>__PROJECT__</h1>
      <p>Vanilla JavaScript · __CONTEXT__</p>
    </header>
    <section>
      <h2>Launch checklist</h2>
      <div data-checklist></div>
    </section>
__HEALTH_PANEL____PANELS__  </main>`;

  const checklist = root.querySelector('[data-checklist]');
  let items = loadChecklist();
  items.forEach((item, index) => {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = item.done;
    checkbox.addEventListener('change', () => { items = toggleItem(items, index); });
    label.append(checkbox, document.createTextNode(item.label));
    checklist.append(label);
  });
__HEALTH_SETUP__}
