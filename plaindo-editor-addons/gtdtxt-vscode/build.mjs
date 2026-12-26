import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { collectionFiles, contextsFile } from '@plaindo/gtdtxt-core';
import { palette } from '../../plaindo-shared-syntax/highlighting.mjs';

const source = JSON.parse(await readFile('package.json', 'utf8'));
const guide = (await readFile('README.md', 'utf8')).replaceAll('\r\n', '\n');
const { scripts, devDependencies, ...manifest } = source;
manifest.contributes.languages[0].filenames = [...collectionFiles, contextsFile];
manifest.contributes.colors = Object.entries(palette).map(([role, { light, dark }]) => ({
  id: `gtdtxt.${role}`,
  description: `Foreground color for GTD.txt ${role} tokens.`,
  defaults: { light, dark, highContrastLight: light, highContrast: dark },
}));

await mkdir('dist', { recursive: true });
await build({
  entryPoints: ['src/extension.mjs'],
  outfile: 'dist/extension.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node16',
  external: ['vscode'],
  legalComments: 'eof',
});

await Promise.all([
  writeFile('dist/package.json', JSON.stringify(manifest, null, 2) + '\n'),
  // Inside the editor the add-on is already installed, so its page starts after the installation steps.
  writeFile('dist/README.md', guide.replace(/## Install\n[\s\S]*?(?=## )/u, '').replace(/!\[[^\]]*\]\([^)]*\)\n\n/u, '').replace(/## Build from source[\s\S]*$/u, '')),
  copyFile('LICENSE', 'dist/LICENSE'),
  copyFile('../../plaindo-browser-addons/assets/icon-128.png', 'dist/icon.png'),
  copyFile('node_modules/@plaindo/gtdtxt-core/LICENSE', 'dist/Core-LICENSE.txt'),
]);
