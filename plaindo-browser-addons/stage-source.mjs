// Collects the files that Mozilla needs to rebuild the Firefox add-on into firefox/source.
// PlainDo Core is included as the exact npm package, so the build does not depend on a release staying online.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const target = join(root, 'firefox', 'source');
const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
const { resolved, integrity } = lock.packages['node_modules/@plaindo/gtdtxt-core'];
const tarball = `vendor/${resolved.split('/').at(-1)}`;

await rm(target, { recursive: true, force: true });
await mkdir(join(target, 'vendor'), { recursive: true });
for (const path of ['assets', 'src', 'test', 'build.mjs', 'capture.html', 'inline.html', 'inline.css', 'styles.css', 'LICENSE',
  'chrome/manifest.json', 'chrome/icon-128.png', 'firefox/manifest.json']) {
  await mkdir(dirname(join(target, path)), { recursive: true });
  await cp(join(root, path), join(target, path), { recursive: true });
}
await cp(join(root, 'packaging', 'MOZILLA-REVIEW.md'), join(target, 'README.md'));

const response = await fetch(resolved);
if (!response.ok) throw new Error(`PlainDo Core could not be downloaded (HTTP ${response.status}).`);
const core = Buffer.from(await response.arrayBuffer());
if (`sha512-${createHash('sha512').update(core).digest('base64')}` !== integrity) throw new Error('PlainDo Core does not match package-lock.json.');
await writeFile(join(target, tarball), core);
for (const name of ['package.json', 'package-lock.json']) {
  const text = await readFile(join(root, name), 'utf8');
  await writeFile(join(target, name), text.replaceAll(resolved, `file:${tarball}`));
}
execFileSync(process.execPath, ['--check', join(target, 'build.mjs')]);
