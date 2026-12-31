// Writes this plugin into a checkout of herenowgr/PlainDo-obsidian, where Obsidian reads it.
// Usage: node stage-repository.mjs <checkout>
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
if (!process.argv[2]) throw new Error('Name the checkout to write into.');
const target = resolve(process.argv[2]);
const entries = await readdir(target);
if (!entries.includes('.git')) throw new Error(`${target} is not a Git checkout.`);
for (const name of entries) {
  if (name !== '.git') await rm(join(target, name), { recursive: true, force: true });
}

async function copy(from, to = from) {
  await mkdir(dirname(join(target, to)), { recursive: true });
  await cp(join(root, from), join(target, to), { recursive: true });
}

// Every replacement must match, so a renamed path stops the update instead of breaking the build.
async function rewrite(file, from, to) {
  const text = (await readFile(join(target, file), 'utf8')).replaceAll('\r\n', '\n');
  if (!text.includes(from)) throw new Error(`${file} does not contain ${from}`);
  await writeFile(join(target, file), text.replaceAll(from, to));
}

for (const path of ['.github', '.gitignore', 'LICENSE', 'README.md', 'build.mjs', 'manifest.json', 'package.json',
  'package-lock.json', 'src', 'test']) await copy(path);
await copy('../plaindo-shared-syntax/highlighting.mjs', 'src/highlighting.mjs');
await copy('../assets/readme/obsidian-syntax.webp', 'assets/obsidian-syntax.webp');

await rewrite('src/records.js', '../../plaindo-shared-syntax/highlighting.mjs', './highlighting.mjs');
await rewrite('build.mjs', '../plaindo-shared-syntax/highlighting.mjs', './src/highlighting.mjs');
await rewrite('package.json', '"build": "node build.mjs"', '"build": "node build.mjs ."');
await rewrite('README.md', '../assets/readme/obsidian-syntax.webp', 'assets/obsidian-syntax.webp');
await rewrite('README.md', '## License\n', `## Source

The source for this repository is prepared from the [\`plaindo-obsidian\`](https://github.com/herenowgr/PlainDo-addons/tree/main/plaindo-obsidian) folder of PlainDo Add-ons and reviewed before publication. Report problems and suggest changes [there](https://github.com/herenowgr/PlainDo-addons/issues).

## License
`);
