import assert from 'node:assert/strict';
import test from 'node:test';
import { localDate, parseRecord } from '@plaindo/gtdtxt-core';
import { chooseInbox, chooseNoteFolder, connectCollection, getCollection, quickSave, saveCapture } from '../src/inbox.js';

function fakeFile(text, { beforeClose, failAt, initialPermission = 'granted', answer = 'granted' } = {}) {
  let contents = text;
  let aborted = false;
  let requests = 0;
  const contentsAsBlob = () => new Blob([contents]);
  return {
    kind: 'file',
    name: 'inbox.txt',
    getFile: async () => contentsAsBlob(),
    queryPermission: async () => initialPermission,
    requestPermission: async () => { requests += 1; return answer; },
    get aborted() { return aborted; },
    get contents() { return contents; },
    get requests() { return requests; },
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

test('capture appends one dated record and preserves UTF-8 BOM and CRLF', async () => {
  const initial = '\uFEFFFirst item\r\nAnother item\r\n';
  const file = fakeFile(initial, { initialPermission: 'prompt' });
  const input = { text: '  Βρες\nτη νέα\tπροσφορά ', url: 'https://example.com/quote?download=yes' };
  assert.deepEqual(await saveCapture(file, input), { duplicate: false });
  assert.equal(file.requests, 1);
  assert.equal(file.contents, initial + localDate() + ' Βρες τη νέα προσφορά url:https://example.com/quote?download=yes\r\n');
  assert.deepEqual(await saveCapture(file, input), { duplicate: true });
  assert.equal(file.contents.split('url:').length, 2);
});

test('URL-only captures store a single raw URL and deduplicate its normalized spelling', async () => {
  const initial = '\uFEFFFirst item\r\nAnother item\r\n';
  const file = fakeFile(initial);
  const input = { text: 'Ignore even control characters\u0000', url: '  HTTPS://EXAMPLE.COM:443  ', urlOnly: true };
  assert.deepEqual(await saveCapture(file, input), { duplicate: false });
  assert.equal(file.contents, initial + localDate() + ' https://example.com/\r\n');
  assert.deepEqual(await saveCapture(file, { url: 'https://example.com/', urlOnly: true }), { duplicate: true });
  assert.equal(file.contents, initial + localDate() + ' https://example.com/\r\n');
});

test('URL-only captures reject missing and invalid URLs before requesting write permission', async () => {
  const file = fakeFile('First item', { initialPermission: 'prompt' });
  for (const url of [undefined, ' ', 'file:///local', 'https://user:test@example.com/', 'https://example.com/path with spaces']) {
    await assert.rejects(saveCapture(file, { text: 'Ignored', url, urlOnly: true }), /valid HTTP or HTTPS/);
  }
  assert.equal(file.requests, 0);
  assert.equal(file.contents, 'First item');
});

test('aborts the staged write when another program changes the Inbox', async () => {
  const file = fakeFile('First item', { beforeClose: (before) => before + '\nAnother editor wrote this' });
  await assert.rejects(saveCapture(file, { text: 'Review it', url: '' }), /changed before saving/);
  assert.equal(file.aborted, true);
  assert.equal(file.contents, 'First item\nAnother editor wrote this');
});

test('rejects invalid input and a wrong file before granting permission', async () => {
  const file = fakeFile('', { initialPermission: 'prompt' });
  await assert.rejects(saveCapture(file, { text: ' ', url: '' }), /Enter capture text/);
  await assert.rejects(saveCapture(file, { text: 'Review it', url: 'file:///local' }), /valid HTTP or HTTPS/);
  await assert.rejects(saveCapture(file, { text: 'Review it', url: 'https://user:test@example.com/' }), /valid HTTP or HTTPS/);
  await assert.rejects(saveCapture({ ...file, name: 'todo.txt' }, { text: 'Review it' }), /existing inbox.txt/);
  assert.equal(file.requests, 0);
  assert.equal(file.contents, '');
});

test('permission denial and malformed UTF-8 keep the existing Inbox untouched', async () => {
  const denied = fakeFile('First item', { initialPermission: 'prompt', answer: 'denied' });
  await assert.rejects(saveCapture(denied, { text: 'Review it' }), /Allow Chrome/);
  assert.equal(denied.contents, 'First item');
  const unreadable = { ...fakeFile(''), getFile: async () => new Blob([new Uint8Array([0xc3, 0x28])]) };
  await assert.rejects(saveCapture(unreadable, { text: 'Review it' }), /UTF-8 text file/);
});

test('canceling the file picker leaves the previous Inbox choice alone', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'showOpenFilePicker');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'showOpenFilePicker', previous);
    else delete globalThis.showOpenFilePicker;
  });
  globalThis.showOpenFilePicker = async () => { throw new DOMException('Canceled', 'AbortError'); };
  assert.equal(await chooseInbox(), null);
});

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
          get(key) { return { result: store.get(key) }; },
          put(value, key) { store.set(key, value); return { result: key }; },
        }),
      };
      queueMicrotask(() => transaction.oncomplete());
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
  const { directory } = withCollection(t, file);
  await connectCollection();
  await assert.rejects(
    quickSave({ kind: 'selection', title: 'April prices', url: 'https://example.com/prices', selection: 'Excerpt' }),
    { code: 'partial', path: 'files/clips/april-prices.md' },
  );
  const replacement = fakeFile(file.contents);
  directory.entries.set('inbox.txt', replacement);
  await quickSave({ kind: 'note-link', title: 'April prices', path: 'files/clips/april-prices.md' });
  await assert.rejects(quickSave({ kind: 'note-link', title: 'April prices', path: 'files/../outside.md' }), /path is invalid/);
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
