// The manual's one nicety: a Copy button on each code block. Every page reads the same without it.
window.addEventListener('error', (e) => console.error('manual:', e.message, e.error));
window.addEventListener('unhandledrejection', (e) => console.error('manual: unhandled rejection', e.reason));

for (const pre of document.querySelectorAll('.code pre')) {
  const button = Object.assign(document.createElement('button'), { className: 'copy', type: 'button', textContent: 'Copy' });
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      button.textContent = 'Copied';
    } catch (err) {
      console.error('copying failed', err);
      button.textContent = 'Copy failed: select the text';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 2500);
  });
  pre.before(button);
}
