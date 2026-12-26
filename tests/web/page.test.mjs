// The page itself: the parts its scripts reach for exist, every control has a name, and every file it needs is here.
// Run with: node --test tests/web/*.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const docs = new URL('../../docs/', import.meta.url);
const read = (name) => readFileSync(new URL(name, docs), 'utf8');
const html = read('index.html');
const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const plain = (text) => text.replace(/^\s*\/\/.*$/gm, ''); // examples in comments aren't requests
const scripts = readdirSync(docs, { recursive: true }).filter(
  (name) => name.endsWith('.js') && !/^(fx|vendor)/.test(name),
);
const code = scripts.map((name) => plain(read(name))).join('\n');
const all = (pattern, text) => [...text.matchAll(pattern)].map((match) => match[1]);

test('every part the scripts ask for by name is on the page', () => {
  const onPage = new Set([...all(/\bid="([^"]+)"/g, html), ...all(/\bid: ['"]([\w-]+)['"]/g, code)]);
  const asked = new Set(all(/['"]#([a-z][\w-]*)['" ]/g, code).filter((id) => !/^[0-9a-f]{3,8}$/.test(id))); // colours aside
  assert.ok(asked.size > 5, 'the scripts look for their parts by id');
  const made = all(/\bid: `([\w-]+)\$\{/g, code); // ids a script builds itself, like `dial-${name}`
  const missing = [...asked].filter((id) => !onPage.has(id) && !made.some((start) => id.startsWith(start)));
  assert.deepEqual(missing, []);
});

test('ids are used once', () => {
  const ids = all(/\bid="([^"]+)"/g, html);
  assert.deepEqual(
    ids.filter((id, i) => ids.indexOf(id) !== i),
    [],
  );
});

test('every input and select has a name for screen readers', () => {
  const labelled = new Set(all(/<label[^>]*\bfor="([^"]+)"/g, main));
  const wrapped = all(/<label[^>]*>([\s\S]*?)<\/label>/g, main).join(' ');
  for (const tag of main.match(/<(?:input|select|textarea)\b[^>]*>/g) || []) {
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    assert.ok(/aria-label/.test(tag) || labelled.has(id) || wrapped.includes(tag), `${tag} has no label`);
  }
});

test('one h1, and no heading level is skipped', () => {
  const levels = all(/<h([1-6])\b/g, html).map(Number);
  assert.equal(levels.filter((level) => level === 1).length, 1);
  levels.reduce((above, level) => {
    assert.ok(level <= above + 1, `h${level} follows h${above}`);
    return level;
  }, 0);
});

test('every file the page and its scripts load is in the repo', () => {
  const local = all(/(?:src|href)="([^"#:?]+)"/g, html).filter((path) => !path.startsWith('/') && path !== './');
  const data = all(/['"](data\/[\w./-]+\.\w+)['"]/g, code);
  for (const path of new Set([...local, ...data])) assert.ok(existsSync(new URL(path, docs)), `${path} is missing`);
  for (const name of scripts)
    for (const path of all(/(?:from|import|import\()\s*['"](\.[^'"]+)['"]/g, read(name)))
      assert.ok(existsSync(new URL(path, new URL(name, docs))), `${name} imports ${path}, which is missing`);
});

test('nothing is loaded from another site, and the content policy says so', () => {
  const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
  assert.match(policy, /default-src 'self'|default-src 'none'/);
  assert.doesNotMatch(policy, /https?:|\*/);
  const loaded = [
    ...all(/<(?:script|img|source|iframe)\b[^>]*\bsrc="(https?:[^"]+)"/g, html),
    ...all(/<link rel="(?:stylesheet|modulepreload|preload)"[^>]*href="(https?:[^"]+)"/g, html),
    ...all(/(?:from|import\(|fetch\()\s*['"](https?:[^'"]+)['"]/g, code),
  ];
  assert.deepEqual(loaded, []);
});

test('the page says what it is before any script runs', () => {
  assert.match(html, /<title>[^<]{10,}<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]{50,}"/);
  assert.match(html, /<noscript>/);
});
