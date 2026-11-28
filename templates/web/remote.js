// Version 1 contract: mount an element and return a cleanup function.
export const apiVersion = 1;

export function mount(target) {
  const message = document.createElement('p');
  message.textContent = 'Connected to the remote.';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Run remote action';
  button.addEventListener('click', () => { message.textContent = 'Remote action completed.'; });
  target.replaceChildren(message, button);
  return () => target.replaceChildren();
}
