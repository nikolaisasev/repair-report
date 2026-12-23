import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Keeps the locale files in step: `en.json` is an empty placeholder for later,
 * but it must carry exactly the same keys as `de.json`.
 */

const readLocale = (language) => JSON.parse(
  readFileSync(new URL(`../locales/${language}.json`, import.meta.url), 'utf8'),
);

function collectKeys(node, prefix = '') {
  return Object.entries(node).flatMap(([key, value]) => {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    return value !== null && typeof value === 'object' ? collectKeys(value, path) : [path];
  });
}

test('every German text is a non empty string', () => {
  const de = readLocale('de');
  collectKeys(de).forEach((path) => {
    const value = path.split('.').reduce((node, part) => node[part], de);
    assert.equal(typeof value, 'string', path);
    assert.notEqual(value.trim(), '', path);
  });
});

test('the English placeholder has the same keys as the German file', () => {
  assert.deepEqual(collectKeys(readLocale('en')).sort(), collectKeys(readLocale('de')).sort());
});
