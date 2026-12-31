import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('.', import.meta.url));
const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ['src/background.js', 'src/capture.js', 'src/inline.js'],
  outdir: 'dist',
  write: false,
  bundle: true,
  target: ['chrome120', 'firefox140'],
  platform: 'browser',
  format: 'iife',
  legalComments: 'inline',
  logLevel: 'info',
});

const shared = [
  ['capture.html', 'capture.html'],
  ['styles.css', 'styles.css'],
  ['inline.html', 'inline.html'],
  ['inline.css', 'inline.css'],
  ['LICENSE', 'LICENSE'],
  ['assets/icon-32.png', 'icon-32.png'],
  ['assets/icon-128.png', 'icon-128.png'],
  ['node_modules/@plaindo/gtdtxt-core/LICENSE', 'CORE-LICENSE.txt'],
];

await Promise.all(['chrome', 'firefox'].map(async (browser) => {
  const dist = join(root, browser, 'dist');
  await mkdir(dist, { recursive: true });
  await Promise.all([
    ...outputFiles.map(({ path, contents }) => writeFile(join(dist, basename(path)), contents)),
    ...[...shared, [`${browser}/manifest.json`, 'manifest.json']].map(([source, name]) =>
      copyFile(join(root, source), join(dist, name))),
  ]);
}));

// The Chrome Web Store asks for a data notice inside the add-on and for an icon with transparent space around it.
// Firefox shows its own data notice during installation.
const chromeDist = join(root, 'chrome', 'dist');
const page = await readFile(join(root, 'capture.html'), 'utf8');
const marker = '<!-- Browser data notice -->';
if (!page.includes(marker)) throw new Error('capture.html has no place for the data notice.');
await writeFile(join(chromeDist, 'capture.html'), page.replace(marker,
  '<p class="notice">When you save, Quick Capture writes the page title, its address and any text you select or type to <span id="notice-folder">your collection</span>. Nothing is sent over the internet.</p>'));
await copyFile(join(root, 'chrome', 'icon-128.png'), join(chromeDist, 'icon-128.png'));
