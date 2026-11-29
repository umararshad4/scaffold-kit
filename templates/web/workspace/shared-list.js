import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';

const room = '__PROJECT__-shared-list-v1';
export const initialList = { items: [], ready: false, message: 'Opening local storage…' };

export function openSharedList(update) {
  const doc = new Y.Doc();
  const list = doc.getArray('items');
  let ready = false;
  let closed = false;
  let channel;
  let message = initialList.message;
  const render = () => update({ items: list.toArray().filter(item => typeof item === 'string'), ready, message });
  list.observe(render);
  try {
    const storage = new IndexeddbPersistence(room, doc);
    channel = new BroadcastChannel(room);
    channel.onmessage = ({ data }) => {
      if (data === 'hello') channel.postMessage(Y.encodeStateAsUpdate(doc));
      if (data instanceof Uint8Array) Y.applyUpdate(doc, data, channel);
    };
    doc.on('update', (bytes, origin) => {
      if (!closed && origin !== channel) channel.postMessage(bytes);
    });
    storage.whenSynced.then(() => {
      if (closed) return;
      ready = true;
      message = 'Local storage ready.';
      channel.postMessage('hello');
      render();
    }, () => {
      if (closed) return;
      message = 'Local storage is unavailable.';
      render();
    });
  } catch {
    message = 'This browser could not open local storage or tab sync.';
    render();
  }
  return {
    add(value) {
      const title = value.trim().slice(0, 120);
      if (ready && !closed && title) list.push([title]);
    },
    close() {
      closed = true;
      channel?.close();
      doc.destroy();
    },
  };
}

export function submitItem(form, session) {
  const input = form.elements.namedItem('item');
  if (!session || !(input instanceof HTMLInputElement) || !input.value.trim()) return;
  session.add(input.value);
  form.reset();
  input.focus();
}
