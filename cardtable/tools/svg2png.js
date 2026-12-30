#!/usr/bin/env node
// Card Table — draws an SVG file to a PNG, for game-box art: a box takes PNG,
// JPEG, WebP or GIF images and no SVG, and a plain machine has no image
// tools — but it has the browser the tests use. docs/agents/art.md is the
// manual.
//
//   node cardtable/tools/svg2png.js <in.svg> <out.png> [width in pixels]
//
// The PNG has the SVG's proportions (its width and height attributes, else
// its viewBox) and a transparent background where the SVG paints nothing.
// Without a width it is the SVG's own width. Exit status: 0 when the PNG was
// written, 1 when it could not be, 2 on a bad command.
// Needs the test harness's packages once: `cd cardtable/tests && npm install`.
'use strict';
const fs = require('fs');
const { playwright } = require('../tests/h.js');

/** Draws SVG file `src` to PNG file `out`, `width` pixels wide (default: the SVG's own width): resolves to {w, h}, the PNG's size. */
async function svg2png(src, out, width) {
  const svg = fs.readFileSync(src, 'utf8'), tag = svg.match(/<svg\b[^>]*>/)?.[0];
  if (!tag) throw new Error(`${src}: no <svg> element`);
  const attr = (k) => parseFloat(tag.match(new RegExp(`\\b${k}="([^"]+)"`))?.[1]), box = tag.match(/\bviewBox="([^"]+)"/)?.[1].trim().split(/[\s,]+/).map(Number);
  const w0 = attr('width') || box?.[2], h0 = attr('height') || box?.[3];
  if (!(w0 > 0 && h0 > 0)) throw new Error(`${src}: give the <svg> a width and a height, or a viewBox`);
  const w = Math.round(width || w0), h = Math.round((w * h0) / w0);
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" style="display:block;width:${w}px;height:${h}px"></body>`);
    await page.locator('img').evaluate((img) => img.decode()); // (rejects when the SVG cannot be drawn)
    await page.screenshot({ path: out, omitBackground: true });
  } finally { await browser.close(); }
  return { w, h };
}
module.exports = { svg2png };

if (require.main === module) {
  const [src, out, width] = process.argv.slice(2);
  if (!src || !out || (width !== undefined && !(Number(width) >= 8 && Number(width) <= 4096))) {
    console.error('usage: node svg2png.js <in.svg> <out.png> [width in pixels, 8 to 4096]');
    process.exitCode = 2;
  } else {
    svg2png(src, out, width && Number(width)).then(({ w, h }) => console.log(`drew     ${out} (${w} × ${h} px, ${fs.statSync(out).size.toLocaleString('en-US')} bytes)`),
      (err) => { console.error(`ERROR    ${err.message}`); process.exitCode = 1; });
  }
}
