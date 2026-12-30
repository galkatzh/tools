// Card Table's entry point (index.html loads it; the page's
// Content-Security-Policy runs no inline script).
/** Says `text` in the banner across the top of the page, with an optional link. */
function banner(text, link) {
  const el = Object.assign(document.createElement('div'), { id: 'skew-banner', textContent: text });
  if (link) el.append(' ', Object.assign(document.createElement('a'), { href: location.href, target: '_blank', rel: 'noopener', textContent: link }));
  document.body.prepend(el);
}
if (window.top !== window) {
  // Inside another page's frame the table never starts: that page could lay
  // its own picture over this one and have a player click what they can't
  // see — "Allow" on a box's rules, on a terminal bridge. (The header that
  // forbids framing, frame-ancestors, is not this site's host's to send, and
  // a <meta> policy can't carry it.)
  console.error('Card Table does not run inside a frame of another page');
  banner('Card Table does not run inside another page.', 'Open it in its own tab');
} else {
  // The app loads through import(), so a failure to load or link it (say, a
  // cached core.js older than this app.js right after a deploy: "does not
  // provide an export named …") is said on the page, not left a dead page.
  import('./app.js?v=1').catch((err) => {
    console.error('Card Table failed to load', err);
    banner(`Card Table failed to load (${err.message}) — reload this page`);
  });
}
