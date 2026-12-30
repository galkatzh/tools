// Parse-checks the app's ES modules as real modules (catches what a Function()
// check misses, e.g. a stray `await` or a duplicate export): app.js, the
// rules Worker (rules-worker.js: app.js starts it by URL, never imports it)
// and every local module they import, recursively, so a new module is
// checked as soon as it is imported. Every local import, index.html's
// boot.js and style.css, and boot.js's app.js must carry the code version (MODULE_V in core.js,
// "?v=1"): one left behind pairs a cached file of the previous version with
// this one after a deploy (§0.2, D306).
// Usage: node --experimental-vm-modules parse.js [entry.js ...]   (default: cardtable/app.js and rules-worker.js)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(process.env.APP_ROOT || path.join(__dirname, '../..'), 'cardtable');
const todo = process.argv.length > 2 ? process.argv.slice(2).map((f) => path.resolve(f)) : ['boot.js', 'app.js', 'rules-worker.js'].map((f) => path.join(APP, f));
const seen = new Set();
const V = `?v=${/export const MODULE_V = (\d+);/.exec(fs.readFileSync(path.join(APP, 'core.js'), 'utf8'))[1]}`;
let bad = 0;
const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
for (const f of ['boot.js', 'style.css']) {
  if (!html.includes(`${f}${V}`)) { bad++; console.error(`VERSION: index.html loads ${f} without ${V}`); }
}
// (index.html's entry is boot.js — the page's policy runs no inline script — which import()s the app)
if (!fs.readFileSync(path.join(APP, 'boot.js'), 'utf8').includes(`./app.js${V}`)) { bad++; console.error(`VERSION: boot.js imports app.js without ${V}`); }
// A page that runs no inline script must hold none: one would be a dead page, silently.
if (/<script(?![^>]*\bsrc=)[^>]*>/.test(html) || /\son[a-z]+\s*=/.test(html.replace(/<!--[\s\S]*?-->/g, ''))) { bad++; console.error("POLICY: index.html holds an inline script or an on…= handler, which its Content-Security-Policy won't run"); }
// The policy lists the library CDN's files by path (D330: its host alone would serve a rules script any package):
// a module that names a CDN file outside them would be refused in the browser — a dead feature, found here.
const cdn = (/script-src([^;"]*)/.exec(html)?.[1] || '').split(/\s+/).filter((s) => s.startsWith('https://'));
while (todo.length) {
  const f = todo.shift();
  if (seen.has(f)) continue;
  seen.add(f);
  try {
    const src = fs.readFileSync(f, 'utf8');
    const m = new vm.SourceTextModule(src, { identifier: f });
    for (const u of src.match(/https:\/\/cdn\.jsdelivr\.net\/[^\s'"`)]+/g) || []) {
      if (!cdn.some((p) => u.startsWith(p))) { bad++; console.error(`POLICY: ${path.relative(APP, f)} names ${u}, which index.html's script-src does not list`); }
    }
    // (a local specifier carries the module version, "./core.js?v=1": the file is the path)
    for (const s of m.dependencySpecifiers.filter((s) => /^\.\.?\//.test(s))) {
      if (!s.endsWith(V)) { bad++; console.error(`VERSION: ${path.relative(APP, f)} imports ${s} without ${V}`); }
      todo.push(path.resolve(path.dirname(f), s.replace(/\?.*$/, '')));
    }
    console.log('parses:', path.relative(APP, f));
  } catch (e) {
    bad++;
    console.error('PARSE ERROR', f, e.message, e.stack.split('\n')[1]);
  }
}
process.exit(bad ? 1 : 0);
