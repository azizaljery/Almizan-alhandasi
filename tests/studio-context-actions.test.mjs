import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';

// The menu delegates geometry changes to the editor, which applies the existing
// document and room-lock guards. Exercise the browser event wiring here.
test('context menu offers wall split and opening delete on a small viewport', async t => {
  let chromium;
  try { ({ chromium } = await import('playwright')); }
  catch (error) { if (process.env.MIZAN_REQUIRE_BROWSER_TESTS) throw error; return t.skip('Playwright unavailable'); }
  const source = readFileSync(new URL('../dist/studio-context.mjs', import.meta.url));
  const server = http.createServer((req, res) => {
    if (req.url === '/studio-context.mjs') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(source);
    } else {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html><body><canvas tabindex="0"></canvas></body></html>');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    try {
      browser = await chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
    } catch (error) {
      if (process.env.MIZAN_REQUIRE_BROWSER_TESTS) throw error;
      return t.skip('Chromium unavailable');
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const calls = await page.evaluate(async () => {
      const { installStudioContext } = await import('/studio-context.mjs');
      const calls = [];
      const editor = {
        opts: {}, canvas: document.querySelector('canvas'),
        doc: { walls: [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }], openings: [{ id: 'o1', kind: 'door' }] },
        select: ids => calls.push(['select', ids]), exec: command => calls.push(['exec', command]),
        setTool: tool => calls.push(['tool', tool]), deleteSelection: () => calls.push(['delete']),
      };
      installStudioContext(editor, { properties() {}, rename() {}, rooms: {} });
      editor.opts.contextMenu({ hit: { kind: 'walls', id: 'w1' }, clientX: 360, clientY: 820 });
      [...document.querySelectorAll('.studio-context button')].find(button => button.textContent === 'تقسيم الجدار من المنتصف').click();
      editor.opts.contextMenu({ hit: { kind: 'openings', id: 'o1' }, clientX: 360, clientY: 820 });
      [...document.querySelectorAll('.studio-context button')].find(button => button.textContent === 'حذف الفتحة').click();
      return calls;
    });
    assert.deepEqual(calls, [
      ['select', ['w1']], ['exec', { type: 'split-wall', id: 'w1', at: { x: 2, y: 0 } }],
      ['select', ['o1']], ['delete'],
    ]);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
