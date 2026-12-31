import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// For node --test, set PLAINDO_CORE_RELEASED and PLAINDO_CORE_CANDIDATE.
// Direct invocation also accepts both paths in that order. Each path is a tarball or its directory.
const [released = process.env.PLAINDO_CORE_RELEASED, candidate = process.env.PLAINDO_CORE_CANDIDATE] = process.argv.slice(2);
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = 'plaindo-browser-addons';
const obsidian = 'plaindo-obsidian';
const vscode = 'plaindo-editor-addons/gtdtxt-vscode';
const syntax = 'plaindo-shared-syntax';
const obsidianFixtures = [
  'test/tag-rename.test.js', 'test/records.test.js', 'test/links.test.js', 'test/editor-view.test.js',
];
const projects = [
  [browser, ['src', 'test/inbox.test.js', 'test/background.test.js', 'assets/icon-32.png',
    'assets/icon-128.png', 'chrome/manifest.json', 'chrome/icon-128.png', 'firefox/manifest.json',
    'capture.html', 'inline.html', 'inline.css', 'styles.css']],
  [obsidian, ['src', 'manifest.json', ...obsidianFixtures]],
  [vscode, ['src', 'README.md']],
];

async function findTarball(input) {
  if (!input) return;
  const path = resolve(input);
  const info = await stat(path, { throwIfNoEntry: false });
  if (info?.isFile()) return path;
  if (!info?.isDirectory()) return;
  const archives = (await readdir(path, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /^plaindo-gtdtxt-core-.+\.tgz$/u.test(entry.name));
  assert.ok(archives.length <= 1, `Choose one gtdtxt-core tarball in ${path}`);
  if (archives.length) return join(path, archives[0].name);
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  assert.equal(result.status, 0,
    `${command} ${args.join(' ')} in ${cwd}\n${result.stdout}${result.stderr}`);
}

async function checkTarball(t, archive, scratch) {
  const core = join(scratch, 'core');
  await mkdir(core, { recursive: true });
  await copyFile(archive, join(scratch, 'core.tgz'));
  run('tar', ['-xzf', 'core.tgz', '-C', 'core', '--strip-components', '1'], scratch);
  const { name } = JSON.parse(await readFile(join(core, 'package.json'), 'utf8'));
  assert.equal(name, '@plaindo/gtdtxt-core');

  for (const file of ['highlighting.mjs', 'highlighting.test.mjs']) {
    await cp(join(root, syntax, file), join(scratch, syntax, file));
  }
  for (const [project, files] of projects) {
    const cwd = join(scratch, project);
    // The local esbuild binary is enough to build offline with either Core package.
    for (const file of ['build.mjs', 'package.json', 'LICENSE', 'node_modules/esbuild', 'node_modules/@esbuild', ...files]) {
      await cp(join(root, project, file), join(cwd, file), { recursive: true });
    }
    await cp(core, join(cwd, 'node_modules/@plaindo/gtdtxt-core'), { recursive: true });
  }

  run(process.execPath, ['--test', '--test-name-pattern=^(quick|Chrome capture|Chrome reports a conflict|a note|a page)',
    'test/inbox.test.js'], join(scratch, browser));
  run(process.execPath, ['--test', 'test/background.test.js'], join(scratch, browser));
  run(process.execPath, ['--test', ...obsidianFixtures], join(scratch, obsidian));
  run(process.execPath, ['--test', `${syntax}/highlighting.test.mjs`], scratch);
  t.diagnostic('Capture, Obsidian and shared syntax fixtures passed');

  for (const [project] of projects) {
    await t.test(`build ${project}`, () => run(process.execPath, ['build.mjs'], join(scratch, project)));
  }
}

test('released and candidate Core match the Add-ons fixtures', async (t) => {
  const inputs = [
    ['Released', await findTarball(released)],
    ['Candidate', await findTarball(candidate)],
  ];
  const missing = inputs.filter(([, archive]) => !archive).map(([label]) => label.toLowerCase());
  if (missing.length) {
    t.skip(`Missing ${missing.join(' and ')} Core tarball input. Set PLAINDO_CORE_RELEASED and PLAINDO_CORE_CANDIDATE.`);
    return;
  }

  const scratch = await mkdtemp(join(tmpdir(), 'plaindo-core-parity-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  for (const [label, archive] of inputs) {
    await t.test(`${label} Core`, (phase) => checkTarball(phase, archive, join(scratch, label)));
  }
});
