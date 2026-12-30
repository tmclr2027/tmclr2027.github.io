import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const publicDir = new URL('./public/', import.meta.url);
const pages = readdirSync(publicDir).filter(name => name.endsWith('.html'));

test('all locally referenced pages, scripts, styles, and images are present', () => {
  for (const page of pages) {
    const html = readFileSync(new URL(page, publicDir), 'utf8');
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const ref = match[1].split('#')[0].split('?')[0];
      if (!ref || /^(https?:|mailto:|data:)/i.test(ref)) continue;
      assert.ok(existsSync(new URL(ref, new URL(page, publicDir))), `${page} -> ${ref}`);
    }
  }
  const css = readFileSync(new URL('styles.css', publicDir), 'utf8');
  for (const match of css.matchAll(/url\(['"]?([^)'"?]+)['"]?\)/g)) {
    if (/^(https?:|data:)/i.test(match[1])) continue;
    assert.ok(existsSync(new URL(match[1], publicDir)), `styles.css -> ${match[1]}`);
  }
});

test('the public directory contains no private repository or working files', () => {
  const excluded = ['.git', '.openai', 'committee.doc', 'volunteers.doc', 'wrangler.toml', '.dev.vars'];
  for (const name of excluded) assert.ok(!existsSync(new URL(name, publicDir)), name);
  assert.equal(pages.length, 8);
});
