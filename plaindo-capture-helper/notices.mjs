// Writes the licenses of every library in the helper to target/THIRD-PARTY-LICENSES.txt.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const packages = new Map();
for (const target of ['x86_64-pc-windows-msvc', 'x86_64-unknown-linux-musl']) {
  const text = execFileSync('cargo', ['metadata', '--locked', '--format-version', '1', '--filter-platform', target], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 });
  const { packages: all, resolve } = JSON.parse(text);
  const nodes = new Map(resolve.nodes.map((node) => [node.id, node]));
  const queue = [resolve.root];
  const seen = new Set(queue);
  for (const id of queue) {
    for (const { pkg, dep_kinds: kinds } of nodes.get(id).deps) {
      if (!seen.has(pkg) && kinds.some(({ kind }) => kind === null)) {
        seen.add(pkg);
        queue.push(pkg);
      }
    }
  }
  for (const entry of all) if (seen.has(entry.id) && entry.id !== resolve.root) packages.set(`${entry.name} ${entry.version}`, entry);
}

const missing = [];
const sections = [...packages].sort(([a], [b]) => a.localeCompare(b)).map(([name, entry]) => {
  const folder = dirname(entry.manifest_path);
  const files = readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice|unlicense)/iu.test(file));
  if (!files.length) missing.push(`${name} (${entry.license})`);
  const texts = files.map((file) => readFileSync(join(folder, file), 'utf8').trim());
  return [`${name} · ${entry.license}`, entry.repository, ...texts].filter(Boolean).join('\n\n');
});
mkdirSync(join(root, 'target'), { recursive: true });
writeFileSync(join(root, 'target/THIRD-PARTY-LICENSES.txt'), `${sections.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);
console.log(`${packages.size} libraries. Without a license file: ${missing.join(', ') || 'none'}`);
