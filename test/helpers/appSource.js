'use strict';
const fs = require('node:fs');
const path = require('node:path');

const APP_SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'app.js'), 'utf8');

/**
 * Returns the body of the first `{ ... }` block at or after `marker` in src/app.js.
 *
 * src/app.js is a browser IIFE that cannot be required, so behavioral tests run
 * real renderer handlers by wrapping the extracted body in `new Function` with
 * fakes for every free variable. Braces inside strings and comments are skipped.
 *
 * @param {string} marker exact source text that precedes the block
 * @param {string} [source]
 * @returns {string}
 */
function extractBlockBody(marker, source = APP_SOURCE) {
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) throw new Error(`marker not found in src/app.js: ${marker}`);
  if (source.indexOf(marker, markerIndex + 1) >= 0) {
    throw new Error(`marker is not unique in src/app.js: ${marker}`);
  }
  const open = source.indexOf('{', markerIndex);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '/' && source[i + 1] === '/') {
      i = source.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i = source.indexOf('*/', i + 2) + 1;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      for (i += 1; i < source.length && source[i] !== ch; i += 1) {
        if (source[i] === '\\') i += 1;
      }
      continue;
    }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced block after marker: ${marker}`);
}

module.exports = { APP_SOURCE, extractBlockBody };
