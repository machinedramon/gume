/**
 * Runs after the build. Writes dist/sw.js from the template, filling in the
 * list of files to store for offline use and a version made from that list,
 * so a new build replaces the old cache and an unchanged build does not.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const template = fileURLToPath(new URL('./sw.template.js', import.meta.url));

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const urls = walk(dist)
  .map((path) => `/${relative(dist, path).split('\\').join('/')}`)
  .filter((url) => {
    if (url === '/sw.js' || url.endsWith('.map') || url.endsWith('.LICENSE.txt')) return false;
    if (url === '/index.html') return false; // stored as "/"
    if (url.startsWith('/store/')) return false; // shown by the browser when installing, never by the app
    if (url.startsWith('/media/')) return false; // the tour film: large, and only watched online
    // Of the font files, only the Latin subsets are needed up front.
    if (url.endsWith('.woff2')) return url.includes('-latin-');
    return true;
  })
  .sort();

const assets = ['/', ...urls];
const version = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 12);

const source = readFileSync(template, 'utf8')
  .replace("'__VERSION__'", JSON.stringify(version))
  .replace("['__ASSETS__']", JSON.stringify(assets, null, 2));

writeFileSync(join(dist, 'sw.js'), source);
console.log(`sw.js: ${assets.length} files precached, version ${version}`);
