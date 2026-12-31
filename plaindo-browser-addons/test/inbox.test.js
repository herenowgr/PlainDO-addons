import assert from 'node:assert/strict';
import test from 'node:test';
import { localDate, parseRecord } from '@plaindo/gtdtxt-core';
import { chooseNoteFolder, connectCollection, getCollection, quickSave } from '../src/inbox.js';

function fakeFile(text, { beforeClose, failAt } = {}) {
  let contents = text;
  let aborted = false;
  const contentsAsBlob = () => new Blob([contents]);
  return {
    kind: 'file',
    name: 'inbox.txt',
    getFile: async () => contentsAsBlob(),
    get aborted() { return aborted; },
    get contents() { return contents; },
    async createWritable(options) {
      assert.deepEqual(options, { mode: 'exclusive' });
      if (failAt === 'open') throw new DOMException('Locked', 'NoModificationAllowedError');
      let staged;
      return {
        async write(next) {
          if (failAt === 'write') throw new DOMException('Disk full', 'QuotaExceededError');
          staged = next;
          if (beforeClose) contents = beforeClose(contents);
        },
        async close() { contents = staged; },
        async abort() { aborted = true; },
      };
    },
  };
}

function fakeDirectory(name, parent = null) {
  const entries = new Map();
  function getEntry(name, kind, options, create) {
    if (!entries.has(name) && options?.create) entries.set(name, create());
    const entry = entries.get(name);
    if (!entry) throw new DOMException('Missing entry', 'NotFoundError');
    if (entry.kind !== kind) throw new DOMException('Wrong kind', 'TypeMismatchError');
    return entry;
  }
  const directory = {
    kind: 'directory',
    name,
    parent,
    entries,
    queryPermission: async () => 'granted',
    isSameEntry: async (other) => directory === other,
    async getFileHandle(name, options) {
      return getEntry(name, 'file', options, () => Object.assign(fakeFile('', directory.newFile), { name }));
    },
    async removeEntry(name) {
      if (!entries.delete(name)) throw new DOMException('Missing entry', 'NotFoundError');
    },
    async getDirectoryHandle(name, options) {
      return getEntry(name, 'directory', options, () => fakeDirectory(name, directory));
    },
    async resolve(other) {
      const path = [];
      while (other !== directory) {
        if (!other.parent) return null;
        path.unshift(other.name);
        other = other.parent;
      }
      return path;
    },
  };
  return directory;
}

function withCollection(t, file) {
  const store = new Map();
  const directory = fakeDirectory('My GTD');
  directory.entries.set('inbox.txt', file);
  let pickerResult = directory;
  const database = {
    close() {},
    transaction() {
      const transaction = {
        objectStore: () => ({
          get(key) {
            const request = { result: store.get(key) };
            queueMicrotask(() => request.onsuccess?.());
            return request;
          },
          put(value, key) { store.set(key, value); return { result: key }; },
        }),
      };
      queueMicrotask(() => queueMicrotask(() => transaction.oncomplete()));
      return transaction;
    },
  };
  for (const [name, value] of Object.entries({
    indexedDB: {
      open() {
        const request = { result: database };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
    showDirectoryPicker: async () => pickerResult,
  })) {
    const existing = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    t.after(() => {
      if (existing) Object.defineProperty(globalThis, name, existing);
      else delete globalThis[name];
    });
  }
  return { directory, pick(value) { pickerResult = value; } };
}

test('quick page capture separates the title and source URL and edits the exact saved line', async (t) => {
  const legacy = '2026-12-20 Analytics | Example — https://example.com/analytics?q=a%2Fb#traffic';
  const initial = `\uFEFFEarlier\r\n${legacy}\r\n`;
  const file = fakeFile(initial);
  withCollection(t, file);
  assert.equal(await getCollection(), null);
  assert.deepEqual(await connectCollection(), { name: 'My GTD', folder: 'files/clips' });
  const page = { kind: 'page', title: 'Analytics | Example', url: 'https://example.com/analytics?q=a%2Fb#traffic' };
  const first = await quickSave(page);
  assert.equal(first.status, 'saved');
  assert.equal(file.contents, `${initial}${localDate()} Analytics | Example url:${page.url}\r\n`);
  const record = parseRecord(first.record, 'inbox.txt');
  assert.equal(record.description, page.title);
  assert.deepEqual(record.metadata.map(({ key, value }) => [key, value]), [['url', page.url]]);
  assert.equal((await quickSave(page)).status, 'duplicate');
  await quickSave({ ...page, kind: 'edit', record: first.record, text: 'Compare plans' });
  const updated = `${localDate()} Analytics | Example — Compare plans url:${page.url}\r\n`;
  assert.equal(file.contents, initial + updated);
  await assert.rejects(quickSave({ ...page, kind: 'edit', record: first.record, text: 'Draft' }), /changed/);
  await quickSave({ ...page, kind: 'edit', record: legacy, text: 'Previous draft' });
  assert.equal(file.contents, `\uFEFFEarlier\r\n2026-12-20 Analytics | Example — Previous draft url:${page.url}\r\n${updated}`);
});

test('Chrome refuses to edit a copied row in a different collection with the same name', async (t) => {
  const first = fakeFile('');
  const { directory, pick } = withCollection(t, first);
  await connectCollection();
  const page = { kind: 'page', title: 'Workshop', url: 'https://example.test/' };
  const { record, collectionId } = await quickSave(page);
  const original = first.contents;
  const second = fakeFile(original);
  const other = fakeDirectory(directory.name);
  other.entries.set('inbox.txt', second);
  pick(other);
  await connectCollection();
  const edit = { ...page, kind: 'edit', record, collectionId, text: 'Review' };
  await assert.rejects(quickSave(edit), /The saved Inbox entry changed/);
  assert.equal(first.contents, original);
  assert.equal(second.contents, original);
  pick(directory);
  await connectCollection();
  const again = await quickSave(page);
  assert.equal((await quickSave({ ...edit, collectionId: again.collectionId })).status, 'saved');
  assert.match(first.contents, /Review/);
});

test('a page without a tab title uses its hostname and retains its full link', async (t) => {
  const file = fakeFile('');
  withCollection(t, file);
  await connectCollection();
  const url = 'https://example.com/path#heading';
  const capture = await quickSave({ kind: 'page', url });
  assert.equal(capture.record, `${localDate()} example.com url:${url}`);
  assert.equal((await quickSave({ kind: 'page', title: url, url })).status, 'duplicate');
});

test('quick note keeps the excerpt, source and relative link in a chosen folder', async (t) => {
  const file = fakeFile('');
  const { directory, pick } = withCollection(t, file);
  await connectCollection();
  const files = await directory.getDirectoryHandle('files', { create: true });
  const outside = await directory.getDirectoryHandle('outside', { create: true });
  pick(outside);
  await assert.rejects(chooseNoteFolder(), /inside files/);
  const notes = await files.getDirectoryHandle('Travel notes', { create: true });
  pick(notes);
  assert.deepEqual(await chooseNoteFolder(), { name: 'My GTD', folder: 'files/Travel notes' });
  const selection = { kind: 'selection', title: 'April prices', url: 'https://example.com/prices', selection: 'One\r\n\r\nTwo' };
  const result = await quickSave(selection);
  assert.equal(result.path, 'files/Travel notes/april-prices.md');
  assert.equal((await notes.getFileHandle('april-prices.md')).contents, '# April prices\n\nSource: https://example.com/prices\n\nOne\n\nTwo\n');
  assert.match(file.contents, / file:files\/Travel%20notes\/april-prices\.md/u);
  assert.equal((await quickSave(selection)).status, 'duplicate');
  assert.equal((await quickSave({ ...selection, selection: 'Another excerpt' })).path, 'files/Travel notes/april-prices-2.md');
  assert.equal(notes.entries.size, 2);
});

test('quick note reports partial success and can retry the link without creating another note', async (t) => {
  const file = fakeFile('', { beforeClose: (before) => before + 'External edit' });
  const { directory, pick } = withCollection(t, file);
  await connectCollection();
  const selection = { kind: 'selection', title: 'April prices', url: 'https://example.com/prices', selection: 'Excerpt' };
  const partial = await quickSave(selection).catch(error => error);
  assert.equal(partial.code, 'partial');
  assert.equal(partial.path, 'files/clips/april-prices.md');
  assert.ok(partial.collectionId);
  const retry = { kind: 'note-link', title: selection.title, path: partial.path, collectionId: partial.collectionId };
  const replacement = fakeFile(file.contents);
  directory.entries.set('inbox.txt', replacement);
  await assert.rejects(quickSave({ ...retry, collectionId: undefined }), { code: 'conflict' });
  const other = fakeDirectory(directory.name);
  other.entries.set('inbox.txt', fakeFile('Existing B'));
  pick(other);
  await connectCollection();
  await quickSave({ ...selection, selection: 'Another note' });
  const before = other.entries.get('inbox.txt').contents;
  await assert.rejects(quickSave(retry), { code: 'conflict' });
  assert.equal(other.entries.get('inbox.txt').contents, before);
  other.entries.set('inbox.txt', fakeFile(before, { failAt: 'write' }));
  const partialB = await quickSave({ ...selection, title: 'Other' }).catch(error => error);
  assert.equal(partialB.code, 'partial');
  assert.notEqual(partialB.collectionId, retry.collectionId);
  pick(directory);
  await connectCollection();
  await assert.rejects(quickSave({ ...retry, collectionId: partialB.collectionId }), { code: 'conflict' });
  pick(other);
  await connectCollection();
  await assert.rejects(quickSave(retry), { code: 'conflict' });
  pick(directory);
  await connectCollection();
  assert.equal((await quickSave(retry)).status, 'saved');
  assert.equal((await quickSave(retry)).status, 'duplicate');
  await assert.rejects(quickSave({ ...retry, path: 'files/../outside.md' }), /path is invalid/);
  const files = await directory.getDirectoryHandle('files');
  assert.equal((await files.getDirectoryHandle('clips')).entries.size, 1);
  assert.match(replacement.contents, /^External edit\n.*file:files\/clips\/april-prices\.md$/u);
});

test('a note that could not be written leaves no empty file and the retry keeps its name', async (t) => {
  const { directory } = withCollection(t, fakeFile(''));
  await connectCollection();
  const capture = { kind: 'selection', title: 'Example', url: 'https://example.com/', selection: 'Text' };
  await quickSave({ ...capture, title: 'Other' });
  const clips = directory.entries.get('files').entries.get('clips');
  for (const failAt of ['open', 'write']) {
    clips.newFile = { failAt };
    await assert.rejects(quickSave(capture));
    assert.deepEqual([...clips.entries.keys()], ['other.md']);
  }
  clips.newFile = undefined;
  assert.equal((await quickSave(capture)).path, 'files/clips/example.md');
});

test('quickSave keeps collection preferences and preserves Inbox bytes', async (t) => {
  const initial = '\uFEFFEarlier\r\n';
  const file = fakeFile(initial);
  const { directory, pick } = withCollection(t, file);
  await connectCollection();
  const files = await directory.getDirectoryHandle('files', { create: true });
  pick(await files.getDirectoryHandle('Field notes', { create: true }));
  await chooseNoteFolder();
  globalThis.showDirectoryPicker = async () => { throw new DOMException('Canceled', 'AbortError'); };
  assert.equal(await connectCollection(), null);
  assert.equal(await chooseNoteFolder(), null);
  assert.deepEqual(await getCollection(), { name: 'My GTD', folder: 'files/Field notes' });

  const page = { kind: 'page', title: 'Call +30', url: '  HTTPS://EXAMPLE.TEST:443  ' };
  let requests = 0;
  directory.queryPermission = async () => 'prompt';
  directory.requestPermission = async () => { requests += 1; return 'denied'; };
  for (const url of [undefined, ' ', 'file:///local', 'https://user:test@example.test/', 'https://example.test/has space']) {
    await assert.rejects(quickSave({ ...page, url }, { prompt: true }), /valid HTTP or HTTPS/);
  }
  await assert.rejects(quickSave(page), { code: 'permission' });
  assert.equal(requests, 0);
  await assert.rejects(quickSave(page, { prompt: true }), { code: 'permission' });
  assert.equal(requests, 1);
  assert.equal(file.contents, initial);
  directory.queryPermission = async () => 'granted';
  assert.equal((await quickSave(page)).status, 'saved');
  assert.equal((await quickSave({ ...page, url: 'https://example.test/' })).status, 'duplicate');
  assert.equal(file.contents, initial + localDate() + ' Call +30 url:https://example.test/\r\n');

  const malformed = new Uint8Array([0xc3, 0x28]);
  const unreadable = { ...fakeFile(''), getFile: async () => new Blob([malformed]) };
  directory.entries.set('inbox.txt', unreadable);
  await assert.rejects(quickSave(page), /UTF-8 text file/);

  const contested = fakeFile(initial, { beforeClose: (before) => before + 'External edit\r\n' });
  directory.entries.set('inbox.txt', contested);
  await assert.rejects(quickSave(page), /changed before saving/);
  assert.equal(contested.aborted, true);
  assert.equal(contested.contents, initial + 'External edit\r\n');
});

test('Chrome capture keeps excerpt whitespace and retries only the saved note link', async (t) => {
  const file = fakeFile('\uFEFFEarlier\r\n');
  const { directory } = withCollection(t, file);
  await connectCollection();
  const url = 'https://example.test/';
  const date = localDate();
  const page = { kind: 'page', title: 'Call +30', url };
  const previous = date + ' Call +30 url:https://example.test/';
  const edited = date + ' Call +30 \u2014 After lunch url:https://example.test/';
  await quickSave(page);
  const edit = { ...page, kind: 'edit', record: previous, text: 'After lunch' };
  assert.equal((await quickSave(edit)).status, 'saved');
  assert.equal((await quickSave(edit)).status, 'duplicate');
  const initial = '\uFEFFEarlier\r\n' + edited + '\r\n';
  assert.equal(file.contents, initial);

  const selection = { kind: 'selection', title: 'Workshop', url, selection: '  One\r\n\r\nTwo  \r\n' };
  const first = date + ' Review note “Workshop” file:files/clips/workshop.md\r\n';
  const second = date + ' Review note “Workshop” file:files/clips/workshop-2.md\r\n';
  await quickSave(selection);
  const clips = directory.entries.get('files').entries.get('clips');
  assert.equal(clips.entries.get('workshop.md').contents, '# Workshop\n\nSource: https://example.test/\n\n  One\n\nTwo  \n');
  assert.equal(file.contents, initial + first);

  const failing = fakeFile(file.contents, { failAt: 'write' });
  directory.entries.set('inbox.txt', failing);
  const path = 'files/clips/workshop-2.md';
  const partial = await quickSave({ ...selection, selection: 'Another excerpt' }).catch(error => error);
  assert.equal(partial.code, 'partial');
  assert.equal(partial.path, path);
  assert.equal(failing.contents, initial + first);
  assert.equal(clips.entries.get('workshop-2.md').contents, '# Workshop\n\nSource: https://example.test/\n\nAnother excerpt\n');
  directory.entries.set('inbox.txt', file);
  const retry = { kind: 'note-link', title: 'Workshop', path, collectionId: partial.collectionId };
  assert.equal((await quickSave(retry)).status, 'saved');
  assert.equal((await quickSave(retry)).status, 'duplicate');
  assert.equal(file.contents, initial + first + second);
  assert.deepEqual([...clips.entries.keys()], ['workshop.md', 'workshop-2.md']);
});

test('Chrome reports a conflict when the original and proposed rows coexist', async (t) => {
  const record = '2026-12-20 Workshop url:https://example.test/';
  const original = record + '\n2026-12-20 Workshop \u2014 Review url:https://example.test/\n';
  const file = fakeFile(original);
  withCollection(t, file);
  await connectCollection();
  const pending = assert.rejects(quickSave({ kind: 'edit', title: 'Workshop', url: 'https://example.test/', record, text: 'Review' }), /changed/);
  await pending.finally(() => assert.equal(file.contents, original));
});
