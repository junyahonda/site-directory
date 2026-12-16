import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderDirectory } from '../scripts/render-directory.mjs';
import { sites } from '../sites.mjs';

test('directory entries have unique names and HTTPS addresses', () => {
  assert.ok(sites.length > 0);
  const names = new Set();
  const urls = new Set();

  for (const { name, url, summary, status, ...rest } of sites) {
    assert.ok(typeof name === 'string' && name.trim(), 'Site name is required');
    assert.ok(typeof summary === 'string' && summary.trim(), `${name} needs a summary`);
    assert.ok(['live', 'coming soon'].includes(status), `${name} has an invalid status`);

    const nameKey = name.trim().toLowerCase();
    const address = new URL(url);
    assert.equal(address.protocol, 'https:', `${name} must have an HTTPS URL`);
    assert.ok(!names.has(nameKey), `Duplicate name: ${name}`);
    assert.ok(!urls.has(address.href), `Duplicate URL: ${url}`);
    names.add(nameKey);
    urls.add(address.href);

    assert.deepEqual(Object.keys(rest), [], `${name} has unsupported fields`);
  }
});

test('the initial HTML contains all live site links without needing JavaScript', async () => {
  const html = await renderDirectory();
  const list = html.match(/<ul id="site-list"[^>]*>([\s\S]*?)<\/ul>/)[1];
  const links = [...list.matchAll(/<a class="site-link" href="([^"]+)"/g)];
  const liveSites = sites.filter(({ status }) => status === 'live');
  assert.ok(liveSites.length > 0);
  assert.deepEqual(
    links.map(([, url]) => url),
    liveSites.map(({ url }) => url.replaceAll('&', '&amp;')),
  );
  assert.doesNotMatch(html, /<!-- site-(count|list) -->/);
});

test('the rendered directory loads AdSense once and links to the Privacy Policy', async () => {
  const html = await renderDirectory();
  const adSense = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-6960555514609122" crossorigin="anonymous"></script>';
  const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
  assert.equal((head.match(/<script\b/g) || []).length, 1);
  assert.ok(head.includes(adSense));
  assert.match(html, /<a href="\/privacy\.html">Privacy Policy<\/a>/);
  assert.doesNotMatch(html, /serviceWorker|localStorage|sessionStorage|indexedDB/i);
});

test('the Privacy Policy covers AdSense cookies, browser storage, and the way back', async () => {
  const html = await readFile(new URL('../privacy.html', import.meta.url), 'utf8');
  assert.match(html, /<h1>Privacy<br>Policy<span>\.<\/span><\/h1>/);
  assert.match(html, /Google AdSense/);
  assert.match(html, /cookies or similar technologies/);
  assert.match(html, /does not use cookies, local storage, session storage, or IndexedDB/);
  assert.match(html, /<a class="back-link" href="\/">Back to the directory/);
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css">/);
});

test('public pages do not link to GitHub or source code', async () => {
  const rendered = await renderDirectory();
  for (const html of [rendered, await readFile(new URL('../privacy.html', import.meta.url), 'utf8'), await readFile(new URL('../404.html', import.meta.url), 'utf8')]) {
    assert.doesNotMatch(html, /github\.com|>Source<|>GitHub</i);
  }
});

test('coming-soon entries show their domain as text instead of a link', async () => {
  const html = await renderDirectory([{
    name: 'New & Upcoming',
    url: 'https://future.example.com/',
    summary: 'A <fresh> idea.',
    status: 'coming soon',
  }]);
  assert.match(html, /<h3>New &amp; Upcoming<\/h3>/);
  assert.match(html, /A &lt;fresh&gt; idea\./);
  assert.match(html, /<span class="site-domain">future\.example\.com<\/span>/);
  assert.doesNotMatch(html, /href="https:\/\/future\.example\.com/);
});
