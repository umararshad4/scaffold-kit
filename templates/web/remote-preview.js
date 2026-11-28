// Use the same public ES module entry that independently deployed hosts import.
const address = new URL('remote.js', document.baseURI).href;
const remote = await import(/* @vite-ignore */ address);
remote.mount(document.querySelector('#panel'));
