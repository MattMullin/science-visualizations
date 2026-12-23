import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
try {
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1000 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto(process.env.EXPLORER_URL || new URL('index.html', import.meta.url).href);
    await page.waitForSelector('body[data-ready]', { timeout: 5000 });
    const tap = async (selector) => page.locator(selector)[width < 1000 ? 'tap' : 'click']({ timeout: 2000 });
    const nav = async (section) => {
      if (await page.isVisible('#navbutton')) await tap('#navbutton');
      await tap('nav [data-open="' + section + '"]');
    };
    assert.equal(await page.locator('#tracks option').count(), 10);
    assert.equal(await page.textContent('#depth'), '12.80');
    await tap('#hideprofile');
    assert.equal(await page.isVisible('#chart'), false);
    const pos = await page.evaluate(() => {
      const t = tracks.find((t) => t.id === '0873'),
        r = t.rows[Math.floor(t.rows.length / 2)];
      return { x: projection.x(r[1] / 1e6), y: projection.y(r[2] / 1e6) };
    });
    await page.locator('#geography')[width < 1000 ? 'tap' : 'click']({ position: pos });
    assert.equal(await page.inputValue('#tracks'), '0873');
    assert.equal(await page.isVisible('#chart'), true);
    await page.selectOption('#tracks', '0545');
    await tap('#expandbutton');
    await tap('#closer');
    assert.ok(await page.evaluate(() => plot.span < 105));
    await page.locator('#chart').press('ArrowLeft');
    await tap('#full');
    await tap('#expandbutton');
    await tap('#layerbutton');
    await tap('#grid');
    await tap('#layerbutton');
    await tap('#zoomin');
    await tap('#reset');
    await tap('.cap [data-open=help]');
    assert.match(await page.textContent('#details'), /ATL03/);
    await tap('#dismiss');
    await nav('data');
    const download = page.waitForEvent('download', { timeout: 5000 });
    await tap('#one');
    const content = await readFile(await (await download).path(), 'utf8');
    assert.equal(content.trim().split('\n').length, 2704);
    assert.match(content, /ATL24_20181103075345_05450107_007_01_003_01.h5/);
    await tap('#dismiss');
    await nav('source');
    await tap('#dismiss');
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, height, 'passed');
  }
} finally {
  await browser.close();
}
