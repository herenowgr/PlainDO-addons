import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile, chmod } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const windows = process.platform === 'win32';
const host = process.env.PLAINDO_HELPER
  ?? fileURLToPath(new URL(`../target/release/plaindo-capture-helper${windows ? '.exe' : ''}`, import.meta.url));

async function run(args, input, env) {
  const child = spawn(host, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ...env } });
  const chunks = [];
  child.stdout.on('data', (chunk) => chunks.push(chunk));
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  return { code: await exit, output: Buffer.concat(chunks) };
}

function frame(value) {
  const payload = Buffer.from(JSON.stringify(value));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(payload.length);
  return Buffer.concat([length, payload]);
}

async function send(args, input, env) {
  const { code, output } = await run(args, input, env);
  assert.equal(code, 0);
  assert.equal(output.readUInt32LE(), output.length - 4);
  return JSON.parse(output.subarray(4).toString('utf8'));
}

async function collection(t, client) {
  const scratch = await realpath(await mkdtemp(join(tmpdir(), 'plaindo-helper-')));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const root = join(scratch, 'collection');
  await mkdir(root);
  const env = { LOCALAPPDATA: scratch, HOME: scratch, XDG_CONFIG_HOME: '', XDG_DATA_HOME: '' };
  const config = join(scratch, 'test-config.json');
  const inbox = join(root, 'inbox.txt');
  const request = (op, capture) => send(['--test-settings', client, config], frame({ op, capture }), env);
  const connect = () => writeFile(config, JSON.stringify({ root, folder: 'files/clips' }));
  return { root, config, inbox, request, connect, env };
}

const localDay = () => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' }).format();

test('Firefox keeps native capture bytes through edits, collisions and partial retry', async (t) => {
  const { root, config, inbox, request, connect } = await collection(t, 'firefox');
  await connect();
  const original = '\uFEFFEarlier\r\n';
  await writeFile(inbox, original);
  const url = 'https://example.test/';
  const date = localDay();
  const page = { kind: 'page', title: 'Call +30', url };
  await request('quickSave', page);
  const record = date + ' Call “+30” url:https://example.test/';
  assert.deepEqual(await readFile(inbox), Buffer.from(original + record + '\r\n'));
  const edit = { ...page, kind: 'edit', record, text: 'After lunch' };
  assert.equal((await request('quickSave', edit)).result.status, 'saved');
  assert.equal((await request('quickSave', edit)).result.status, 'duplicate');
  const edited = original + date + ' Call “+30” \u2014 After lunch url:https://example.test/\r\n';
  assert.deepEqual(await readFile(inbox), Buffer.from(edited));

  const selection = { kind: 'selection', title: 'Workshop', url, selection: '\r\n \t\r\n  One\r\n\r\nTwo  \r\n \t' };
  await request('quickSave', selection);
  assert.deepEqual(await readFile(join(root, 'files/clips/workshop.md')),
    Buffer.from('# Workshop\n\nSource: https://example.test/\n\n  One\r\n\r\nTwo  \n'));
  const first = edited + date + ' Review note “Workshop” file:files/clips/workshop.md\r\n';
  assert.deepEqual(await readFile(inbox), Buffer.from(first));

  const invalid = Buffer.from([255]);
  await writeFile(inbox, invalid);
  const partial = await request('quickSave', { ...selection, selection: 'Another excerpt' });
  const path = 'files/clips/workshop-2.md';
  assert.equal(partial.code, 'partial');
  assert.equal(partial.path, path);
  assert.deepEqual(await readFile(inbox), invalid);
  assert.deepEqual(await readFile(join(root, path)), Buffer.from('# Workshop\n\nSource: https://example.test/\n\nAnother excerpt\n'));
  await writeFile(inbox, first);
  assert.ok(partial.collectionId);
  const retry = { kind: 'bound-note-link', title: 'Workshop', url, path, collectionId: partial.collectionId };
  const other = join(dirname(root), 'second');
  await mkdir(join(other, 'files/clips'), { recursive: true });
  await writeFile(join(other, path), 'Unrelated note');
  await writeFile(join(other, 'inbox.txt'), 'Existing B');
  await writeFile(config, JSON.stringify({ root: other, folder: 'files/clips' }));
  assert.equal((await request('quickSave', retry)).code, 'conflict');
  assert.equal((await request('quickSave', { ...retry, kind: 'note-link', collectionId: undefined })).code, 'conflict');
  assert.equal(await readFile(join(other, 'inbox.txt'), 'utf8'), 'Existing B');
  assert.equal(await readFile(join(other, path), 'utf8'), 'Unrelated note');
  await connect();
  assert.equal((await request('quickSave', retry)).result.status, 'saved');
  assert.equal((await request('quickSave', retry)).result.status, 'duplicate');
  assert.deepEqual(await readFile(inbox), Buffer.from(first + date + ' Review note “Workshop” file:files/clips/workshop-2.md\r\n'));
  assert.deepEqual((await readdir(join(root, 'files/clips'))).sort(), ['workshop-2.md', 'workshop.md']);
});

test('Firefox binds an edit to the collection that saved the row', async (t) => {
  const { root, config, inbox, request, connect } = await collection(t, 'firefox');
  await connect();
  await writeFile(inbox, '');
  const page = { kind: 'page', title: 'Workshop', url: 'https://example.test/', bindCollection: true };
  const { record, collectionId } = (await request('quickSave', page)).result;
  const original = await readFile(inbox);
  const otherRoot = join(root, '..', 'other', 'collection');
  await mkdir(otherRoot, { recursive: true });
  const otherInbox = join(otherRoot, 'inbox.txt');
  await writeFile(otherInbox, original);
  await writeFile(config, JSON.stringify({ root: otherRoot, folder: 'files/clips' }));
  const edit = { ...page, kind: 'bound-edit', record, collectionId, text: 'Review' };
  assert.equal((await request('quickSave', edit)).code, 'conflict');
  assert.deepEqual(await readFile(inbox), original);
  assert.deepEqual(await readFile(otherInbox), original);
  await connect();
  assert.equal((await request('quickSave', edit)).result.status, 'saved');
  assert.match(await readFile(inbox, 'utf8'), /Review/);
});

test('Firefox reports a conflict when the original and proposed rows coexist', async (t) => {
  const { inbox, request, connect } = await collection(t, 'firefox');
  await connect();
  const record = '2026-12-20 Workshop url:https://example.test/';
  const original = Buffer.from(record + '\n2026-12-20 Workshop \u2014 Review url:https://example.test/\n');
  await writeFile(inbox, original);
  const reply = await request('quickSave', { kind: 'edit', title: 'Workshop', url: 'https://example.test/', record, text: 'Review' });
  assert.deepEqual(await readFile(inbox), original);
  assert.equal(reply.code, 'conflict');
});

test('Firefox captures pages, edits, notes and retries', async (t) => {
  const { root, inbox, request, connect } = await collection(t, 'firefox');
  assert.deepEqual(await request('getCollection'), { ok: true, result: null });
  await connect();
  await writeFile(inbox, '\uFEFFExisting task\r\n');
  const configured = await request('getCollection');
  assert.equal(configured.result.folder, 'files/clips');

  const page = { kind: 'page', title: 'Page title', url: 'https://example.test/page' };
  const first = await request('quickSave', page);
  assert.equal(first.result.status, 'saved');
  assert.match(first.result.record, /^\d{4}-\d{2}-\d{2} Page title url:https:\/\/example\.test\/page$/u);
  assert.equal((await request('quickSave', page)).result.status, 'duplicate');
  const edit = { ...page, kind: 'edit', record: first.result.record, text: 'Follow up' };
  assert.equal((await request('quickSave', edit)).result.status, 'saved');
  assert.match(await readFile(inbox, 'utf8'), /^\uFEFFExisting task\r\n[^\r\n]+ Page title — Follow up url:https:\/\/example\.test\/page\r\n$/u);
  assert.equal((await request('quickSave', { ...edit, text: 'Different note' })).code, 'conflict');

  const selection = { ...page, kind: 'selection', title: 'Long passage', selection: 'One\n\nTwo' };
  const selected = await request('quickSave', selection);
  assert.equal(selected.result.path, 'files/clips/long-passage.md');
  assert.match(selected.result.record, /Review note “Long passage” file:files\/clips\/long-passage\.md$/u);
  assert.equal(await readFile(join(root, selected.result.path), 'utf8'),
    '# Long passage\n\nSource: https://example.test/page\n\nOne\n\nTwo\n');
  assert.equal((await request('quickSave', selection)).result.status, 'duplicate');
  assert.deepEqual(await readdir(join(root, 'files/clips')), ['long-passage.md']);
  const different = await request('quickSave', { ...selection, selection: 'Different excerpt' });
  assert.equal(different.result.path, 'files/clips/long-passage-2.md');
  assert.equal((await request('quickSave', { ...selection, kind: 'note-link', path: 'files/../outside.md' })).code, 'permission');

  const original = await readFile(inbox);
  await writeFile(inbox, Buffer.from([255]));
  const partial = await request('quickSave', { ...selection, title: 'Retry example' });
  assert.equal(partial.code, 'partial');
  assert.equal(partial.path, 'files/clips/retry-example.md');
  await writeFile(inbox, original);
  const retry = await request('quickSave', {
    ...selection, kind: 'note-link', title: 'Retry example', path: partial.path, collectionId: partial.collectionId,
  });
  assert.equal(retry.result.status, 'saved');
  assert.equal((await request('quickSave', { ...page, url: 'file:///local' })).code, 'input');
  const literal = await request('quickSave', { ...page, title: 'Find +project @home file:bad id:3 h:2' });
  assert.match(literal.result.record, /Find “\+project” “@home” “file:bad” “id:3” h:2/u);
  const untitled = await request('quickSave', { ...page, title: page.url });
  assert.match(untitled.result.record, /^\d{4}-\d{2}-\d{2} example\.test url:https:\/\/example\.test\/page$/u);
});

test('Firefox preserves Unicode note paths on save and retry', async (t) => {
  const { root, config, inbox, request } = await collection(t, 'firefox');
  await writeFile(config, JSON.stringify({ root, folder: 'files/Team\u00a0notes %\uFEFFΑ' }));
  const selection = { kind: 'selection', title: 'Test', selection: 'One', url: 'https://example.test/' };
  await writeFile(inbox, '');
  const first = await request('quickSave', selection);
  assert.ok(first.result.record.endsWith('file:files/Team%C2%A0notes%20%25%EF%BB%BFΑ/test.md'));
  await writeFile(inbox, Buffer.from([255]));
  const partial = await request('quickSave', { ...selection, selection: 'Two' });
  assert.equal(partial.code, 'partial');
  await writeFile(inbox, first.result.record);
  const link = { ...selection, kind: 'bound-note-link', path: partial.path, collectionId: partial.collectionId };
  const saved = await request('quickSave', link);
  assert.ok(saved.result.record.endsWith('file:files/Team%C2%A0notes%20%25%EF%BB%BFΑ/test-2.md'));
  assert.equal((await request('quickSave', link)).result.status, 'duplicate');
});

test('Thunderbird saves a dated plain text reference', async (t) => {
  const { inbox, request, connect } = await collection(t, 'thunderbird');
  assert.deepEqual(await request('getCollection'), { ok: true, result: null });
  const capture = { subject: 'Ανανέωση συμβολαίου', messageId: '<abc123@example.org>' };
  assert.equal((await request('saveThunderbird', capture)).code, 'setup');
  await writeFile(inbox, '\uFEFFExisting task\r\n');
  await connect();
  const first = await request('saveThunderbird', capture);
  assert.equal(first.result.status, 'saved');
  assert.match(first.result.record, /^\d{4}-\d{2}-\d{2} Ανανέωση συμβολαίου — Open in Thunderbird \(mid:abc123@example\.org\)$/u);
  assert.equal((await request('saveThunderbird', { ...capture, messageId: 'abc123@example.org' })).result.status, 'duplicate');
  assert.deepEqual(await readFile(inbox), Buffer.from('\uFEFFExisting task\r\n' + localDay() +
    ' Ανανέωση συμβολαίου \u2014 Open in Thunderbird (mid:abc123@example.org)\r\n'));
  assert.equal(await readFile(inbox, 'utf8'), `\uFEFFExisting task\r\n${first.result.record}\r\n`);

  const literal = await request('saveThunderbird', {
    subject: 'Reply\r\n+project @office file:bad id:3',
    messageId: 'a+b=c/d%odd@example.org',
  });
  assert.match(literal.result.record, /Reply “\+project” “@office” “file:bad” “id:3” — Open in Thunderbird \(mid:a%2Bb%3Dc%2Fd%25odd@example\.org\)$/u);
  const hidden = await request('saveThunderbird', { ...capture, subject: 'Subject\uFEFF+project\uFEFF@office\uFEFFid:t1' });
  assert.ok(hidden.result.record.includes('Subject “+project” “@office” “id:t1”'));
  const addressLiteral = await request('saveThunderbird', { ...capture, messageId: 'a%z@[127.0.0.1]' });
  assert.match(addressLiteral.result.record, /\(mid:a%25z@%5B127\.0\.0\.1%5D\)$/u);
  const noSubject = await request('saveThunderbird', { subject: '', messageId: 'empty@example.org' });
  assert.match(noSubject.result.record, /\(No subject\) — Open in Thunderbird/u);
  const notice = await request('saveThunderbird', { ...capture, messageId: '<org/repo/actions/runs/42>' });
  assert.ok(notice.result.record.endsWith('(mid:org%2Frepo%2Factions%2Fruns%2F42)'));

  const before = await readFile(inbox, 'utf8');
  for (const messageId of ['', 'missing-at', '/repo', 'org//repo', 'org/../repo', 'org/repo%2F4', 'org/repo#4',
    'org/repo -compose', 'abc@example.org\r\nnext', 'abc)@example.org', 'abc%27@example.org', 'abc@[]', 'abc@["]']) {
    assert.equal((await request('saveThunderbird', { ...capture, messageId })).code, 'input');
  }
  assert.equal((await request('quickSave', { kind: 'page', title: 'Forbidden', url: 'https://example.org' })).code, 'input');
  assert.equal(await readFile(inbox, 'utf8'), before);
});

test('simultaneous captures all reach the Inbox', async (t) => {
  const { root, inbox, request, connect } = await collection(t, 'firefox');
  await connect();
  await writeFile(inbox, '');
  const pages = Array.from({ length: 12 }, (_, index) => ({ kind: 'page', title: `Page ${index}`, url: `https://example.test/${index}` }));
  const results = await Promise.all(pages.map((page) => request('quickSave', page)));
  assert.ok(results.every((reply) => reply.result?.status === 'saved'));
  assert.equal((await readFile(inbox, 'utf8')).split('\n').length, 12);
  assert.deepEqual((await readdir(root)).filter((name) => name.endsWith('.tmp')), []);
});

for (const timing of ['1', 'exchange']) {
  test('external Inbox edit survives capture and retry at ' + timing, async (t) => {
    const { root, config, inbox, env, connect, request } = await collection(t, 'firefox');
    await connect();
    await writeFile(inbox, '\uFEFFFirst\r\n');
    const page = { kind: 'selection', title: 'Held page', selection: 'Excerpt', url: 'https://example.test/' };
    const child = spawn(host, ['--test-settings', 'firefox', config], {
      windowsHide: true, env: { ...process.env, ...env, PLAINDO_HELPER_PAUSE_BEFORE_REPLACE: timing },
    });
    const closed = once(child, 'close');
    const chunks = [];
    child.stdout.on('data', chunk => chunks.push(chunk));
    try {
      child.stdin.write(frame({ op: 'quickSave', capture: page }));
      const [ready] = await Promise.race([once(child.stderr, 'data'), closed]);
      assert.equal(String(ready).trim(), 'Ready to replace Inbox');
      const changed = '\uFEFFFirst\r\nOther editor\r\n';
      await writeFile(inbox, changed);
      child.stdin.end('1');
      assert.deepEqual(await closed, [0, null]);
      const failed = JSON.parse(Buffer.concat(chunks).subarray(4));
      assert.equal(failed.ok, false);
      assert.ok(failed.collectionId && failed.path);
      if (timing === 'exchange') {
        assert.equal(failed.code, 'recovery');
        const backup = (await readdir(root)).find(name => name.startsWith('.plaindo-capture-'));
        assert.ok(backup && failed.error.includes(backup));
        assert.equal(await readFile(join(root, backup), 'utf8'), changed);
        const current = await readFile(inbox, 'utf8');
        assert.ok(current.includes('file:' + failed.path));
        // Reconcile both versions using the saved copy, then retry.
        await writeFile(inbox, changed + current.slice('\uFEFFFirst\r\n'.length));
      } else {
        assert.equal(failed.code, 'partial');
        assert.equal(await readFile(inbox, 'utf8'), changed);
      }
      const retry = { ...page, kind: 'bound-note-link', collectionId: failed.collectionId, path: failed.path };
      const saved = await request('quickSave', retry);
      assert.equal(saved.result.status, timing === 'exchange' ? 'duplicate' : 'saved');
      assert.equal((await request('quickSave', retry)).result.status, 'duplicate');
      assert.equal(await readFile(inbox, 'utf8'), changed + saved.result.record + '\r\n');
    } finally {
      child.kill();
      await closed;
    }
  });
}

test('Firefox and Thunderbird share the Inbox lock', async (t) => {
  const { root, config, inbox, env, connect } = await collection(t, 'firefox');
  await connect();
  await writeFile(inbox, '');
  const otherConfig = join(dirname(root), 'thunderbird.json');
  await writeFile(otherConfig, JSON.stringify({ root: `${root}/.`, folder: 'files/clips' }));
  const page = { kind: 'page', title: 'Held page', url: 'https://example.test/' };
  const message = { subject: 'Queued message', messageId: 'queued@example.test' };
  const saveMessage = () => send(['--test-settings', 'thunderbird', otherConfig],
    frame({ op: 'saveThunderbird', capture: message }), env);
  const first = spawn(host, ['--test-settings', 'firefox', config], {
    windowsHide: true,
    env: { ...process.env, ...env, PLAINDO_HELPER_PAUSE_BEFORE_REPLACE: '1' },
  });
  const closed = once(first, 'close');
  const chunks = [];
  first.stdout.on('data', (chunk) => chunks.push(chunk));
  first.stdin.on('error', () => {});
  try {
    first.stdin.write(frame({ op: 'quickSave', capture: page }));
    const [ready] = await Promise.race([once(first.stderr, 'data'), closed]);
    assert.equal(String(ready).trim(), 'Ready to replace Inbox');
    assert.deepEqual(await saveMessage(), {
      ok: false, code: 'conflict', error: 'Another capture is in progress.', path: null,
    });
    assert.equal(await readFile(inbox, 'utf8'), '');
    first.stdin.end('1');
    assert.deepEqual(await closed, [0, null]);
    const saved = JSON.parse(Buffer.concat(chunks).subarray(4));
    assert.equal(saved.result.status, 'saved');
    const queued = await saveMessage();
    assert.equal(queued.result.status, 'saved');
    assert.equal(await readFile(inbox, 'utf8'), `${saved.result.record}\n${queued.result.record}`);
  } finally {
    first.kill();
    await closed;
  }
});

test('malformed messages get an answer', async (t) => {
  const { config } = await collection(t, 'firefox');
  const args = ['--test-settings', 'firefox', config];
  const long = Buffer.alloc(4);
  long.writeUInt32LE(900_001);
  assert.equal((await send(args, long)).code, 'input');
  assert.equal((await send(args, Buffer.from([9, 0, 0, 0, 123]))).code, 'input');
  assert.equal((await send(args, Buffer.from([2, 0, 0, 0, 255, 254]))).code, 'input');
});

test('links and read-only collections are refused or kept', { skip: windows }, async (t) => {
  const { root, config, inbox, request, connect } = await collection(t, 'firefox');
  const page = { kind: 'page', title: 'Page', url: 'https://example.test/' };
  await connect();
  await writeFile(inbox, 'Existing\n');
  await chmod(inbox, 0o640);
  assert.equal((await request('quickSave', page)).result.status, 'saved');
  assert.equal((await stat(inbox)).mode & 0o777, 0o640);
  const link = `${root}-link`;
  await symlink(root, link);
  await writeFile(config, JSON.stringify({ root: link, folder: 'files/clips' }));
  assert.equal((await request('quickSave', page)).code, 'permission');
});

test('installation registers both applications and can be undone', { skip: windows }, async (t) => {
  const { root, inbox } = await collection(t, 'firefox');
  const env = { HOME: root, XDG_DATA_HOME: '', XDG_CONFIG_HOME: '' };
  assert.equal((await run(['--install'], '', env)).code, 0);
  assert.equal((await run(['--install'], '', env)).code, 0);
  const manifests = join(root, process.platform === 'darwin'
    ? 'Library/Application Support/Mozilla/NativeMessagingHosts' : '.mozilla/native-messaging-hosts');
  for (const [name, id] of [['eu.plaindo.quick_capture', 'quick-capture@plaindo.eu'], ['eu.plaindo.thunderbird_capture', 'thunderbird-capture@plaindo.eu']]) {
    const manifest = JSON.parse(await readFile(join(manifests, `${name}.json`), 'utf8'));
    assert.deepEqual([manifest.name, manifest.type, manifest.allowed_extensions], [name, 'stdio', [id]]);
    assert.equal((await stat(manifest.path)).mode & 0o111, 0o111);
    const child = spawn(manifest.path, [join(manifests, `${name}.json`), id], { env: { ...process.env, ...env } });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stdin.end(frame({ op: 'getCollection' }));
    await new Promise((resolve) => child.once('close', resolve));
    assert.deepEqual(JSON.parse(Buffer.concat(chunks).subarray(4)), { ok: true, result: null });
    if (name === 'eu.plaindo.thunderbird_capture') {
      const settings = process.platform === 'darwin' ? dirname(manifest.path) : join(root, '.config/plaindo-capture-helper');
      await writeFile(join(settings, name + '.json'), JSON.stringify({ root, folder: 'files/clips' }));
      await writeFile(inbox, '');
      const result = await send([join(manifests, name + '.json'), id], frame({
        op: 'saveThunderbird', capture: { subject: 'Test', messageId: 'test@example.test' },
      }), env);
      assert.equal(result.result.status, 'saved');
      assert.ok((await readdir(dirname(manifest.path))).some(name => /^collection-[a-f0-9]{64}\.lock$/.test(name)));
    }
  }
  assert.equal((await run(['--uninstall'], '', env)).code, 0);
  assert.match(await readFile(inbox, 'utf8'), /mid:test@example\.test/);
  assert.deepEqual(await readdir(manifests), []);
  const left = await readdir(root, { recursive: true });
  assert.deepEqual(left.filter((name) => /helper|quick_capture|thunderbird_capture/u.test(name)), []);
});

/** A stand-in for MailCraft's control channel, with its own settings folder and the helper's own settings. */
async function mailcraft(t, messages) {
  const { root, inbox } = await collection(t, 'mailcraft');
  const key = 'ab'.repeat(32);
  const state = { selected: [], module: 'mail', opening: false, impostor: false, focused: 0, requests: [] };
  const execute = (command, params) => {
    if (command === 'folder.list') {
      const folder = (id, kind, folders = []) => ({ id, kind, folders });
      return { accounts: [{ folders: [folder(1, 'inbox', [folder(2, 'custom')]), folder(3, 'deleted'), folder(4, 'archive')] }] };
    }
    if (command === 'mail.list') {
      const wanted = /^subject:"(.*)"$/u.exec(params.query)?.[1];
      const found = messages.filter(({ folder, subject }) => folder === params.folder && (!wanted || subject.includes(wanted)));
      return { messages: found.filter(({ under }) => !under).map(({ id }) => ({ id, conversation: messages.filter(({ under }) => under === id).map((m) => m.id) })) };
    }
    if (command === 'mail.get') return messages.find(({ id }) => id === params.id);
    if (command === 'mail.select') return void (state.selected = [params.id]);
    return undefined;
  };
  const answer = ({ method, params, key: given, agent }) => {
    if (method === 'auth.challenge') {
      const secret = state.impostor ? 'cd'.repeat(32) : key;
      return { ok: true, result: { proof: createHmac('sha256', secret).update(`mailcraft-control-v1 ${params.nonce}`).digest('hex') } };
    }
    if (given !== key) return { ok: false, error: 'wrong key' };
    assert.deepEqual(agent, { allow: [] });
    if (method === 'app.status') return { ok: true, result: {} };
    if (state.opening) return { ok: false, error: 'the mailbox is still opening' };
    if (method === 'ui.inspect') return { ok: true, result: { view: { module: state.module }, selection: { messages: state.selected } } };
    if (method === 'ui.focus') return { ok: true, result: void (state.focused += 1) ?? {} };
    return { ok: true, result: execute(params.command, params.params) ?? {} };
  };
  const server = createServer((socket) => {
    let text = '';
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      text += chunk;
      for (let end = text.indexOf('\n'); end >= 0; end = text.indexOf('\n')) {
        const request = JSON.parse(text.slice(0, end));
        text = text.slice(end + 1);
        state.requests.push(request);
        socket.write(`${JSON.stringify(answer(request))}\n`);
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const env = { APPDATA: root, LOCALAPPDATA: root, HOME: root, XDG_CONFIG_HOME: '', XDG_DATA_HOME: '', PLAINDO_HELPER_QUIET: '1' };
  const channel = join(root, { win32: 'MailCraft', darwin: 'Library/Application Support/MailCraft' }[process.platform] ?? '.config/mailcraft');
  const settings = join(root, {
    win32: 'PlainDoMailCraftCapture/collection.json',
    darwin: 'Library/Application Support/PlainDoCaptureHelper/eu.plaindo.mailcraft_capture.json',
  }[process.platform] ?? '.config/plaindo-capture-helper/eu.plaindo.mailcraft_capture.json');
  await mkdir(channel, { recursive: true });
  await mkdir(dirname(settings), { recursive: true });
  await writeFile(join(channel, `control-key.local-${port}`), key);
  await writeFile(settings, JSON.stringify({ root, folder: 'files/clips' }));
  await writeFile(inbox, 'Existing\n');
  const command = async (...args) => JSON.parse((await run(['--mailcraft', ...args], '', env)).output.toString('utf8'));
  return { root, env, inbox, state, channel, command, settings };
}

const emails = [
  { id: 11, folder: 1, subject: 'Invoice for +project', messageId: '<invoice@example.org>' },
  { id: 12, folder: 1, subject: 'Offer', messageId: 'offer@example.org' },
  { id: 13, folder: 1, subject: 'Offer', messageId: 'offer-reply@example.org', under: 12 },
  { id: 14, folder: 2, subject: 'Offer', messageId: 'offer-nested@example.org' },
  { id: 15, folder: 3, subject: 'Offer', messageId: 'offer-deleted@example.org' },
];

test('MailCraft reports a valid Inbox independently of channel and shortcut', async (t) => {
  const { root, settings, inbox, command } = await mailcraft(t, emails);
  const ready = (await command('status')).result;
  assert.equal(ready.open, true);
  assert.equal(ready.shortcut, null);
  assert.equal(ready.collection, root.split(/[\\/]/).at(-1));
  await writeFile(settings, JSON.stringify({ root: join(root, 'missing'), folder: 'files/clips' }));
  assert.equal((await command('status')).result.collection, null);
  assert.equal(await readFile(inbox, 'utf8'), 'Existing\n');
});

test('MailCraft saves the selected email', async (t) => {
  const { inbox, state, command } = await mailcraft(t, emails);
  assert.equal((await command('save')).code, 'input');
  state.selected = [11, 12];
  assert.match((await command('save')).error, /only one/u);
  state.selected = [11];
  state.module = 'calendar';
  assert.equal((await command('save')).code, 'input');
  state.module = 'mail';
  const saved = await command('save');
  assert.equal(saved.result.status, 'saved');
  assert.match(saved.result.record, /^\d{4}-\d{2}-\d{2} Invoice for “\+project” — Open in MailCraft \(mid:invoice@example\.org\)$/u);
  assert.equal((await command('save')).result.status, 'duplicate');
  assert.deepEqual(await readFile(inbox), Buffer.from('Existing\n' + localDay() +
    ' Invoice for “+project” \u2014 Open in MailCraft (mid:invoice@example.org)\n'));
  assert.equal(await readFile(inbox, 'utf8'), `Existing\n${saved.result.record}\n`);
  state.opening = true;
  assert.match((await command('save')).error, /still opening/u);
});

test('MailCraft opens a saved email from any folder', async (t) => {
  const { state, command } = await mailcraft(t, emails);
  for (const [id, title] of [['invoice@example.org', 'Invoice for “+project”'], ['offer@example.org', 'Offer'], ['<offer-reply@example.org>', 'Offer'],
    ['offer-nested@example.org', 'Renamed'], ['offer-deleted@example.org', '']]) {
    assert.deepEqual(await command('open', id, title), { ok: true, result: { status: 'opened' } });
    assert.deepEqual(state.selected, [emails.find(({ messageId }) => messageId.replace(/[<>]/gu, '') === id.replace(/[<>]/gu, '')).id]);
  }
  assert.equal(state.focused, 5);
  assert.equal((await command('open', 'gone@example.org', 'Offer')).code, 'missing');
});

test('MailCraft verifies a captured message before scanning, even after a rename and move', async (t) => {
  const mail = [
    { id: 10059, folder: 1, subject: 'Quarterly review', messageId: 'other@example.test' },
    { id: 10, folder: 1, subject: 'Quarterly review', messageId: '<old@example.test>' },
  ];
  const { state, command, settings, inbox } = await mailcraft(t, mail);
  state.selected = [10];
  assert.equal((await command('save')).result.status, 'saved');
  const entry = await readFile(inbox, 'utf8');
  mail[1].folder = 4;
  state.selected = [10059];
  state.requests.length = 0;
  assert.equal((await command('open', 'old@example.test', 'Edited title')).ok, true);
  assert.deepEqual(state.selected, [10]);
  assert.deepEqual(state.requests.filter(r => r.method === 'engine.execute').map(r => r.params.command),
    ['mail.get', 'mail.select']);
  const index = settings.replace(/\.json$/, '.messages.json');
  assert.doesNotMatch(await readFile(index, 'utf8'), /Quarterly|old@|example\.test/);
  // A different mailbox may reuse a numeric ID. Only the exact Message-ID may be selected.
  mail.push({ ...mail[1], id: 20 });
  mail[1].messageId = 'wrong@example.test';
  assert.equal((await command('open', 'old@example.test', 'Quarterly review')).ok, true);
  assert.deepEqual(state.selected, [20]);
  mail.pop();
  state.selected = [];
  assert.equal((await command('open', 'old@example.test', 'Quarterly review')).code, 'missing');
  assert.deepEqual(state.selected, []);
  assert.equal(await readFile(inbox, 'utf8'), entry);
  assert.equal((await command('off')).ok, true);
  await assert.rejects(stat(index), { code: 'ENOENT' });
});

test('MailCraft can save without an index and can open older entries without one', async (t) => {
  const { state, command, settings } = await mailcraft(t, emails);
  await mkdir(settings.replace(/\.json$/, '.messages.json'));
  state.selected = [11];
  assert.equal((await command('save')).result.status, 'saved');
  assert.equal((await command('open', 'invoice@example.org', 'Renamed')).ok, true);
  assert.deepEqual(state.selected, [11]);
});

test('MailCraft must prove it wrote the key', async (t) => {
  const { state, channel, command } = await mailcraft(t, emails);
  assert.equal((await command('status')).result.open, true);
  state.impostor = true;
  state.requests.length = 0;
  assert.equal((await command('save')).code, 'closed');
  assert.ok(state.requests.every((request) => request.method === 'auth.challenge' && !('key' in request)));
  await rm(channel, { recursive: true });
  assert.equal((await command('save')).code, 'closed');
  assert.equal((await command('status')).result.open, false);
  assert.equal((await command('unknown')).code, 'input');
});

test('the MailCraft shortcut can be added, changed and removed', { skip: !windows }, async (t) => {
  const { root, env, command } = await mailcraft(t, emails);
  assert.equal((await command('on')).code, 'setup');
  await mkdir(join(root, 'PlainDoCaptureHelper'));
  await copyFile(host, join(root, 'PlainDoCaptureHelper/plaindo-capture-helper.exe'));
  assert.equal((await command('on')).result.shortcut, 'Ctrl+Alt+M');
  assert.equal((await command('on', 'ctrl+alt+shift+7')).result.shortcut, 'Ctrl+Alt+Shift+7');
  assert.equal((await command('on', 'Ctrl+M')).code, 'input');
  const menu = join(env.APPDATA, 'Microsoft/Windows/Start Menu/Programs');
  assert.deepEqual(await readdir(menu), ['Save MailCraft email to PlainDo.lnk']);
  assert.equal((await command('off')).ok, true);
  assert.equal((await command('off')).ok, true);
  assert.deepEqual(await readdir(menu), []);
  assert.equal((await command('status')).result.shortcut, null);
  assert.deepEqual(await readdir(join(root, 'PlainDoMailCraftCapture')), []);
});
