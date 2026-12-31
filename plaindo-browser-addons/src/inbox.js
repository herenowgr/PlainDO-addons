import { localDate, parseDocument, parseRecord } from '@plaindo/gtdtxt-core';
import { encodeMetadataValue, isContextToken, isProjectToken, metadataToken } from '@plaindo/gtdtxt-core/parser/tokens';
import { appendLine } from '@plaindo/gtdtxt-core/writing/collectionEdits';
import { fileLinkForPath } from '@plaindo/gtdtxt-core/models/attachments';
import { serializeDocument } from '@plaindo/gtdtxt-core/serializer/serializeDocument';

const filename = 'inbox.txt';
const defaultFolder = 'files/clips';
const collectionKey = 'collection';
const pendingKey = 'pending-note-collections';
const store = 'files';
const permission = { mode: 'readwrite' };
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const editConflict = 'The saved Inbox entry changed. Reopen it in PlainDo to edit it.';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gtdtxt-chrome', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Could not access the saved Inbox choice.', { cause: request.error }));
  });
}

async function inboxPreference(mode, operation) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(store, mode);
      const request = operation(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(new Error('Could not access the saved Inbox choice.', { cause: transaction.error }));
    });
  } finally {
    database.close();
  }
}

function sourceUrl(url, required) {
  const source = String(url ?? '').trim();
  if (!source && !required) return '';
  try {
    const address = new URL(source);
    if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password ||
        /[\s\u0000-\u001f\u007f]/u.test(source) || !/^https?:\/\//iu.test(source)) throw new Error();
    return address.href;
  } catch {
    throw new Error('Enter a valid HTTP or HTTPS source URL.');
  }
}

async function readInbox(handle) {
  const file = await handle.getFile();
  try {
    const bytes = await file.arrayBuffer();
    const text = utf8.decode(bytes);
    if (text.includes('\u0000')) throw new Error();
    return text;
  } catch (error) {
    if (error?.name === 'NotReadableError') throw new Error('The Inbox changed while it was being read. Try saving again.');
    throw new Error('The selected Inbox must be a readable UTF-8 text file.', { cause: error });
  }
}

async function writeCapture(handle, raw, previousRecord) {
  const before = await readInbox(handle);
  const document = parseDocument(before, filename);
  const duplicate = document.lines.some((line) => line.raw === raw);
  const matches = previousRecord ? document.lines.filter((line) => line.raw === previousRecord) : [];
  if (duplicate && (raw === previousRecord || matches.length === 0)) return { duplicate: true };
  let after;
  if (previousRecord) {
    if (duplicate || matches.length !== 1) throw new Error(editConflict);
    matches[0].raw = raw;
    after = serializeDocument(document);
  } else {
    after = appendLine(before, raw);
  }

  const stream = await handle.createWritable({ mode: 'exclusive' });
  try {
    await stream.write(after);
    if (await readInbox(handle) !== before) {
      throw new Error('The Inbox changed before saving. Try saving again.');
    }
    await stream.close();
    return { duplicate: false };
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

function failure(code, message, cause) {
  return Object.assign(new Error(message, { cause }), { code });
}

function folderIsInsideFiles(path) {
  return typeof path === 'string' && (path === 'files' || path.startsWith('files/')) &&
    path.split('/').every((part) => part && part !== '.' && part !== '..' && !/[\\\u0000-\u001f\u007f]/u.test(part));
}

const loadCollection = () => inboxPreference('readonly', (files) => files.get(collectionKey));

function loadIdentifiedCollection() {
  return inboxPreference('readwrite', (files) => {
    const request = files.get(collectionKey);
    request.onsuccess = () => {
      const config = request.result;
      if (config && !config.collectionId) {
        config.collectionId = crypto.randomUUID();
        files.put(config, collectionKey);
      }
    };
    return request;
  });
}

export async function getCollection() {
  const config = await loadCollection();
  return config ? { name: config.handle.name, folder: config.folder } : null;
}

function picker(options) {
  if (!globalThis.showDirectoryPicker) throw failure('setup', 'This browser cannot choose a local collection folder.');
  return globalThis.showDirectoryPicker(options);
}

// Only partial saves need a handle to recognize a reselected folder. Keep one
// per collection for the draft lifetime and prune on the next access.
async function pendingCollections(add) {
  let active;
  await inboxPreference('readwrite', (files) => {
    const request = files.get(pendingKey);
    request.onsuccess = () => {
      const entries = request.result ?? [];
      active = entries.filter(item => item.expiresAt > Date.now() && item.collectionId !== add?.collectionId);
      if (add) active.push({ ...add, expiresAt: Date.now() + 30 * 60 * 1000 });
      if (add || entries.length !== active.length) files.put(active, pendingKey);
    };
    return request;
  });
  return active;
}

export async function connectCollection() {
  try {
    const handle = await picker({ id: 'gtdtxt-collection', mode: 'readwrite' });
    const inbox = await handle.getFileHandle(filename).catch((error) => {
      if (error.name !== 'NotFoundError') throw error;
      throw failure('setup', 'Choose the GTD.txt collection folder that already contains inbox.txt.', error);
    });
    await readInbox(inbox);
    const previous = await loadCollection();
    const sameFolder = previous && await handle.isSameEntry(previous.handle);
    let collectionId = sameFolder && previous.collectionId;
    for (const entry of await pendingCollections()) {
      if (!collectionId && await handle.isSameEntry(entry.handle)) collectionId = entry.collectionId;
    }
    const config = { handle, folder: defaultFolder, collectionId: collectionId || crypto.randomUUID() };
    await inboxPreference('readwrite', (files) => files.put(config, collectionKey));
    return { name: handle.name, folder: defaultFolder };
  } catch (error) {
    if (error.name === 'AbortError') return null;
    throw error;
  }
}

export async function chooseNoteFolder() {
  // Open the picker before reading IndexedDB so the click can authorize it.
  try {
    const selected = await picker({ id: 'gtdtxt-notes', mode: 'readwrite' });
    const config = await loadIdentifiedCollection();
    if (!config) throw failure('setup', 'Connect your GTD.txt collection first.');
    const segments = await config.handle.resolve(selected);
    const folder = segments?.join('/');
    if (!folderIsInsideFiles(folder)) {
      throw new Error('Choose files or a folder inside files in your GTD.txt collection.');
    }
    await inboxPreference('readwrite', (files) => files.put({ ...config, folder }, collectionKey));
    return { name: config.handle.name, folder };
  } catch (error) {
    if (error.name === 'AbortError') return null;
    throw error;
  }
}

function singleLine(value) {
  const line = String(value ?? '').replace(/\s+/gu, ' ').trim();
  if (/[\u0000-\u001f\u007f]/u.test(line)) throw new Error('Remove control characters before saving.');
  return line;
}

function inboxDescription(text) {
  return text.replace(/\S+/gu, (word) =>
    isContextToken(word) || isProjectToken(word) || metadataToken(word, filename) ? `“${word}”` : word);
}

function noteStem(title) {
  const stem = [...title.normalize('NFC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/gu, '')].slice(0, 80).join('').replace(/-$/u, '');
  if (!stem || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu.test(stem)) return 'clip';
  return stem;
}

export function quickCapturePlan(capture) {
  const { kind } = capture;
  if (kind === 'note-link') {
    const path = capture.path;
    if (typeof path !== 'string' || !folderIsInsideFiles(path.slice(0, path.lastIndexOf('/'))) ||
        !/\.md$/iu.test(path) || !fileLinkForPath(path)) throw new Error('The note path is invalid.');
    const title = singleLine(capture.title) || path.split('/').at(-1).slice(0, -3);
    return { kind, title, path, record: `${localDate()} Review note “${inboxDescription(title)}” file:${fileLinkForPath(path)}` };
  }
  const url = sourceUrl(capture.url, true);
  const title = singleLine(capture.title);
  if (kind === 'selection') {
    const selection = String(capture.selection ?? '').replace(/\r\n?/gu, '\n');
    if (!selection.trim() || selection.includes('\u0000')) throw new Error('Select text to save as a note.');
    const noteTitle = title || url;
    return {
      kind,
      title: noteTitle,
      noteStem: noteStem(noteTitle),
      noteContent: `# ${noteTitle}\n\nSource: ${url}\n\n${selection}${selection.endsWith('\n') ? '' : '\n'}`,
    };
  }
  if (kind !== 'page' && kind !== 'edit') throw new Error('The capture type is unsupported.');
  const note = singleLine(capture.text);
  const previousRecord = kind === 'edit' ? capture.record : undefined;
  if (kind === 'edit' && (!previousRecord || /[\r\n]/u.test(previousRecord) ||
      typeof previousRecord !== 'string' || !parseRecord(previousRecord, filename)?.creationDate)) {
    throw new Error('The original Inbox entry is unavailable.');
  }
  const date = previousRecord ? parseRecord(previousRecord, filename).creationDate : localDate();
  const pageTitle = title && title !== url ? title : new URL(url).hostname;
  const description = [inboxDescription(pageTitle), inboxDescription(note)].filter(Boolean).join(' — ');
  return { kind, record: `${date} ${description} url:${encodeMetadataValue('url', url)}`, previousRecord };
}

async function openFileIn(handle, relativePath, createFolders) {
  const segments = relativePath.split('/');
  const name = segments.pop();
  let directory = handle;
  for (const segment of segments) {
    directory = await directory.getDirectoryHandle(segment, { create: createFolders });
  }
  return { directory, name };
}

// Creating a note makes an empty file first. Remove it when the save fails, so that a retry can use the same name.
async function discardEmptyNote(directory, note) {
  try {
    if ((await note.getFile()).size === 0) await directory.removeEntry(note.name);
  } catch {
    // The original error is more useful than a failed cleanup.
  }
}

async function storeNote(handle, relativeFolder, plan) {
  for (let suffix = 1; suffix <= 10000; suffix += 1) {
    const path = `${relativeFolder}/${plan.noteStem}${suffix === 1 ? '' : '-' + suffix}.md`;
    const { directory, name } = await openFileIn(handle, path, true);
    try {
      const existing = await directory.getFileHandle(name);
      if (await (await existing.getFile()).text() === plan.noteContent) return path;
      continue;
    } catch (error) {
      if (error.name === 'TypeMismatchError') continue;
      if (error.name !== 'NotFoundError') throw error;
    }
    const note = await directory.getFileHandle(name, { create: true });
    let stream;
    try {
      stream = await note.createWritable({ mode: 'exclusive' });
      if ((await note.getFile()).size !== 0) {
        await stream.abort();
        continue;
      }
      await stream.write(plan.noteContent);
      if ((await note.getFile()).size !== 0) {
        await stream.abort();
        continue;
      }
      await stream.close();
      return path;
    } catch (error) {
      await stream?.abort().catch(() => {});
      await discardEmptyNote(directory, note);
      throw error;
    }
  }
  throw new Error('Could not find an unused name for the note.');
}

export async function quickSave(capture, { prompt = false, boundEdit = false } = {}) {
  const plan = quickCapturePlan(capture);
  const config = await loadIdentifiedCollection();
  if (plan.kind === 'note-link' && (!capture.collectionId || capture.collectionId !== config?.collectionId)) {
    throw failure('conflict', 'Choose the collection where the note was saved, then add its link again.');
  }
  if (plan.kind === 'edit' && (boundEdit || Object.hasOwn(capture, 'collectionId')) &&
      (!capture.collectionId || capture.collectionId !== config?.collectionId)) throw failure('conflict', editConflict);
  if (!config) throw failure('setup', 'Connect your GTD.txt collection first.');
  const { handle, folder } = config;
  const write = async () => {
    const inbox = await handle.getFileHandle(filename);
    let path = plan.path;
    let record = plan.record;
    if (plan.kind === 'selection') {
      if (!folderIsInsideFiles(folder)) throw new Error('Choose a valid notes folder.');
      path = await storeNote(handle, folder, plan);
      record = quickCapturePlan({ kind: 'note-link', title: plan.title, path }).record;
    } else if (plan.kind === 'note-link') {
      const { directory, name } = await openFileIn(handle, path, false);
      await directory.getFileHandle(name);
    }
    try {
      const { duplicate } = await writeCapture(inbox, record, plan.previousRecord);
      return {
        status: duplicate ? 'duplicate' : 'saved', record,
        ...(path && { path }),
        ...(plan.kind === 'page' && { collectionId: config.collectionId }),
      };
    } catch (error) {
      if (!path) throw error;
      const collectionId = config.collectionId;
      await pendingCollections({ handle, collectionId }).catch(() => {});
      throw Object.assign(failure('partial', 'The note is saved. Retry adding its link to Inbox.', error), { path, collectionId });
    }
  };
  try {
    if (await handle.queryPermission(permission) !== 'granted' &&
        (!prompt || await handle.requestPermission(permission) !== 'granted')) {
      throw failure('permission', 'Allow access to your GTD.txt collection.');
    }
    return navigator.locks ? await navigator.locks.request('gtdtxt-inbox-write', write) : await write();
  } catch (error) {
    if (error.name === 'NotFoundError') throw failure('setup', 'A collection file is unavailable. Reconnect your collection.', error);
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      throw failure('permission', 'Allow access to your GTD.txt collection.', error);
    }
    if (error.name === 'NoModificationAllowedError') throw new Error('Another writer is using the collection. Try again.', { cause: error });
    throw error;
  }
}
