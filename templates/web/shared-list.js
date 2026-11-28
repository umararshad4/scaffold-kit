import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';

const room = '__PROJECT__-shared-list-v1';

class SharedList extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<section>
      <h2>Shared list</h2>
      <p>Open a second tab on this origin to see changes. This browser saves the list locally.</p>
      <form>
        <label>Item <input name="item" maxlength="120" required></label>
        <button type="submit" disabled>Add item</button>
      </form>
      <ul aria-label="Shared items"></ul>
      <small role="status">Opening local storage…</small>
    </section>`;
    const form = this.querySelector('form');
    const input = form.elements.namedItem('item');
    const list = this.querySelector('ul');
    const status = this.querySelector('[role="status"]');
    const ydoc = new Y.Doc();
    this.ydoc = ydoc;
    const items = ydoc.getArray('items');
    const render = () => {
      list.replaceChildren(...items.toArray().map(value => {
        const entry = document.createElement('li');
        entry.textContent = value;
        return entry;
      }));
    };
    items.observe(render);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = input.value.trim();
      if (!value) return;
      items.push([value]);
      form.reset();
      input.focus();
    });

    try {
      const storage = new IndexeddbPersistence(room, ydoc);
      const channel = new BroadcastChannel(room);
      this.channel = channel;
      channel.onmessage = ({ data }) => {
        if (data === 'hello') channel.postMessage(Y.encodeStateAsUpdate(ydoc));
        if (data instanceof Uint8Array) Y.applyUpdate(ydoc, data, channel);
      };
      ydoc.on('update', (update, origin) => {
        if (origin !== channel) channel.postMessage(update);
      });
      storage.whenSynced.then(() => {
        if (this.ydoc !== ydoc) return;
        channel.postMessage('hello');
        form.querySelector('button').disabled = false;
        status.textContent = 'Local storage ready.';
      }, () => {
        if (this.ydoc === ydoc) status.textContent = 'Local storage is unavailable.';
      });
    } catch {
      status.textContent = 'This browser could not open local storage or tab sync.';
    }
  }

  disconnectedCallback() {
    this.channel?.close();
    this.ydoc?.destroy();
    this.ydoc = null;
  }
}

customElements.define('kit-shared-list', SharedList);
