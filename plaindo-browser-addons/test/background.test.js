import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInThisContext } from 'node:vm';

// Select the Firefox storage path so the capture page can run without IndexedDB.
globalThis.browser = { runtime: { getBrowserInfo() {} } };
const { registerCaptureEvents } = await import('../src/background.js');

const pageMenu = 'plaindo-save-page';
const selectionMenu = 'plaindo-save-selection';
const tab = { id: 8, windowId: 3, title: 'Page title', url: 'https://example.com/' };

function harness({ firefox = false } = {}) {
  const handlers = {};
  const listen = (name) => ({ addListener(handler) { handlers[name] = handler; } });
  const data = {};
  const menus = {};
  const tabs = [];
  const captures = [];
  const state = {
    created: [], popups: [], rejectPopup: false, rejectTab: () => false, failStorage: false,
    injections: [], badges: [], injectionError: false, openEditors: [], writeError: null, writing: null,
  };
  registerCaptureEvents({
    runtime: {
      id: 'plain-do',
      ...(firefox ? { getBrowserInfo: async () => ({}) } : {}),
      onInstalled: listen('install'),
      onMessage: listen('message'),
      getURL: (path) => 'chrome-extension://example/' + path,
    },
    contextMenus: {
      removeAll: async () => { for (const id of Object.keys(menus)) delete menus[id]; },
      create: (info, done) => { menus[info.id] = info; done(); },
      onClicked: listen('menu'),
    },
    action: {
      onClicked: listen('toolbar'),
      setBadgeText: async (value) => state.badges.push(value),
      setTitle: async () => {},
    },
    scripting: {
      executeScript: async (request) => {
        if (state.injectionError) throw new Error('Restricted page');
        state.injections.push(request);
        return [{ frameId: 0, documentId: 'document-1', result: state.openEditors }];
      },
    },
    windows: {
      create: async (options) => {
        if (state.rejectPopup) throw new Error('Popups are unavailable');
        state.popups.push(options);
        tabs.push(options.url);
      },
    },
    storage: {
      session: {
        get: async (key) => key ? { [key]: data[key] } : { ...data },
        set: async (values) => {
          if (state.failStorage) throw new Error('Storage quota');
          Object.assign(data, values);
        },
        remove: async (keys) => {
          for (const key of [keys].flat()) delete data[key];
        },
      },
    },
    tabs: {
      onRemoved: listen('tabRemoved'),
      create: async (options) => {
        state.created.push(options);
        if (state.rejectTab(options)) throw new Error('No such tab or window');
        tabs.push(options.url);
      },
    },
  }, {
    quickSave: async (capture) => {
      captures.push(capture);
      await state.writing;
      if (state.writeError) throw state.writeError;
      return { status: 'saved', record: '2026-12-20 Page title \u2014 https://example.com/', ...state.saveResult };
    },
  });
  const lastDraft = () => data['capture:' + new URL(tabs.at(-1)).searchParams.get('draft')];
  return { handlers, data, menus, tabs, state, captures, lastDraft };
}

const editorUrl = 'chrome-extension://example/inline.html';
const editor = { id: 'plain-do', url: editorUrl, frameId: 4, documentId: 'frame-document', tab };
const confirmation = { id: 'plain-do', url: tab.url, frameId: 0, documentId: 'document-1', tab };

// Saves a page and returns functions that send the editor's Save message and the confirmation's fallback request.
async function savedPage(saveResult) {
  const page = harness();
  page.state.saveResult = saveResult;
  await page.handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
  const { editId } = page.state.injections[0].args[0];
  const deliver = (message, sender) => new Promise((resolve) => {
    if (!page.handlers.message(message, sender, resolve)) resolve('ignored');
  });
  const send = (changes = {}, sender = {}) =>
    deliver({ type: 'plain-do-save-edit', id: editId, text: 'Compare plans', ...changes }, { ...editor, ...sender });
  const open = (changes = {}, sender = {}) =>
    deliver({ type: 'plain-do-open-edit', id: editId, ...changes }, { ...confirmation, ...sender });
  return { ...page, editId, send, open };
}

test('reinstalls only the page and selection actions, with disjoint contexts', async () => {
  const { handlers, menus } = harness();
  menus.legacy = {};
  await handlers.install();
  await handlers.install();
  assert.deepEqual(Object.values(menus).map(({ id, title, contexts }) => ({ id, title, contexts })), [
    { id: pageMenu, title: 'Save page to Inbox', contexts: ['page'] },
    { id: selectionMenu, title: 'Save selection as note', contexts: ['selection'] },
  ]);
});

test('Chrome saves the Gmail conversation subject and preserves its complete link', async () => {
  const { handlers, captures } = harness();
  const title = 'Budget - first draft - demo@example.test - Gmail';
  const mail = 'https://mail.google.com/mail/u/2/?ui=2';
  const urls = [
    `${mail}#inbox/18f318d19044a650`,
    `${mail}#label/Team%2FReview/FMfcgzSyntheticLabelThread?projector=1`,
    `${mail}#search/from%3Aquestion%40example.test/FMfcgzSyntheticSearchThread`,
  ];
  for (const url of urls) {
    await handlers.menu({ menuItemId: pageMenu, pageUrl: url }, { ...tab, title, url });
  }
  assert.deepEqual(captures, urls.map(url => ({ kind: 'page', title: 'Budget - first draft', url })));
});

test('Chrome uses the Gmail tab URL if the click omitted its matching conversation fragment', async () => {
  const { handlers, captures } = harness();
  const title = 'Confirm venue - demo@example.test - Gmail';
  const pageUrl = 'https://mail.google.com/mail/u/2/?ui=2';
  const url = `${pageUrl}#inbox/FMfcgzSyntheticInboxThread`;
  await handlers.menu({ menuItemId: pageMenu, pageUrl }, { ...tab, title, url });
  assert.deepEqual(captures, [{ kind: 'page', title: 'Confirm venue', url }]);
});

test('ordinary captures retain their titles and URLs when a Gmail subject or link cannot be established', async () => {
  const chrome = harness();
  const firefox = harness({ firefox: true });
  const title = 'Budget - demo@example.test - Gmail';
  const mail = 'https://mail.google.com/mail/u/2/';
  const message = `${mail}#inbox/FMfcgzSyntheticInboxThread`;
  for (const [pageUrl, tabUrl, pageTitle] of [
    [`${mail}#label/Reports%2FQuarterly`, message, title],
    ['https://mail.google.com/mail/u/1/', message, title],
    ['https://mail.google.com.example.test/mail/u/2/#inbox/FMfcgzSyntheticInboxThread', message, title],
    [message, message, 'Budget'],
  ]) {
    await chrome.handlers.menu({ menuItemId: pageMenu, pageUrl }, { ...tab, title: pageTitle, url: tabUrl });
    assert.deepEqual(chrome.captures.at(-1), { kind: 'page', title: pageTitle, url: pageUrl });
  }
  await firefox.handlers.menu({ menuItemId: pageMenu, pageUrl: message }, { ...tab, title, url: message });
  assert.deepEqual(firefox.captures, [{ kind: 'page', title, url: message }]);
  await chrome.handlers.menu({ menuItemId: selectionMenu, pageUrl: message, selectionText: 'Excerpt' }, { ...tab, title, url: message });
  assert.deepEqual(chrome.captures.at(-1), { kind: 'selection', title, url: message, selection: 'Excerpt' });
});

test('saves pages immediately and offers Edit without opening a page', async () => {
  const { handlers, tabs, captures, state, data } = harness();
  data['capture:stale'] = { expiresAt: 0 };
  await handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
  assert.deepEqual(captures, [{ kind: 'page', title: 'Page title', url: tab.url }]);
  assert.equal(tabs.length, 0);
  assert.equal(data['capture:stale'], undefined);
  const [{ target, args: [{ message, editId, frameUrl, frameOrigin }] }] = state.injections;
  assert.equal(target.tabId, tab.id);
  assert.equal(message, 'Saved to Inbox');
  assert.equal(frameUrl, editorUrl);
  assert.equal(frameOrigin, 'chrome-extension://example');
  assert.equal(data['capture-edit:' + editId].documentId, 'document-1');
});

test('saves an overlay note to the same Inbox entry, once', async () => {
  const { send, captures, tabs, data } = await savedPage();
  assert.deepEqual(await send(), { ok: true });
  assert.deepEqual(captures.slice(1), [{
    kind: 'edit', title: 'Page title', url: tab.url, text: 'Compare plans',
    record: '2026-12-20 Page title — https://example.com/',
  }]);
  assert.equal((await send()).ok, false);
  assert.equal(captures.length, 2);
  assert.equal(tabs.length, 0);
  assert.deepEqual(data, {});
});

test('Edit carries the collection from the save through overlay and popup recovery', async () => {
  const page = await savedPage({ collectionId: 'original-collection' });
  page.state.writeError = Object.assign(new Error('Allow access.'), { code: 'permission' });
  assert.deepEqual(await page.send(), { ok: false, recovering: true });
  assert.equal(page.captures.at(-1).collectionId, 'original-collection');
  assert.equal(page.lastDraft().collectionId, 'original-collection');
});

test('Firefox refuses an edit with an older helper using the existing conflict message', async (t) => {
  const { quickSave } = await import('../src/storage.js');
  const runtime = globalThis.browser.runtime;
  runtime.sendNativeMessage = async (host, { capture }) => capture.kind === 'edit'
    ? { ok: true, result: { status: 'saved' } }
    : { ok: false, code: 'input', error: 'Unknown capture type.' };
  t.after(() => delete runtime.sendNativeMessage);
  await assert.rejects(quickSave({
    kind: 'edit', record: '2026-12-20 Workshop url:https://example.test/',
    title: 'Workshop', text: 'Review', url: 'https://example.test/',
  }), { code: 'conflict', message: 'The original Inbox entry changed. Reopen it in PlainDo to edit.' });
  await assert.rejects(quickSave({ kind: 'note-link' }), { code: 'conflict' });
  await assert.rejects(quickSave({ kind: 'note-link', collectionId: 'original' }), { code: 'helper' });
});

test('rejects overlay saves with the wrong sender, page, tab, ID or note', async () => {
  const { send, captures, editId, data } = await savedPage();
  for (const [changes, sender] of [
    [{}, { id: 'wrong' }],
    [{}, { frameId: 0 }],
    [{}, { frameId: undefined }],
    [{}, { url: undefined }],
    [{}, { url: tab.url }],
    [{}, { url: editorUrl + '?id=' + editId }],
    [{}, { url: 'chrome-extension://example/capture.html' }],
    [{}, confirmation],
    [{ id: 'short' }],
    [{ id: [editId] }],
    [{ text: undefined }],
    [{ text: 'x'.repeat(241) }],
  ]) assert.equal(await send(changes, sender), 'ignored');
  assert.equal((await send({}, { tab: { id: 99 } })).ok, false);
  assert.equal((await send({ id: '00000000-0000-4000-8000-000000000000' })).ok, false);
  const key = 'capture-edit:' + editId;
  const entry = data[key];
  delete data[key];
  assert.match((await send()).error, /no longer available/);
  assert.equal(captures.length, 1);
  data[key] = entry;
  assert.deepEqual(await send({ text: 'x'.repeat(240) }), { ok: true });
});

test('Edit still works long after the save', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const saving = await savedPage();
  const opening = await savedPage();
  t.mock.timers.tick(7 * 24 * 60 * 60 * 1000);
  // A save in another tab clears expired drafts, but not this edit.
  await saving.handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, { ...tab, id: 9 });
  assert.deepEqual(await saving.send(), { ok: true });
  assert.deepEqual(await opening.open(), { ok: true });
  assert.ok(opening.lastDraft().expiresAt > Date.now());
});

test('keeps only the latest edit and open editors for a tab, and none after it closes', async () => {
  const { handlers, data, state, editId, send } = await savedPage();
  const save = async (menuItemId = pageMenu, source = tab) => {
    await handlers.menu({ menuItemId, pageUrl: tab.url, selectionText: 'Selected' }, source);
    return state.injections.at(-1).args[0].editId;
  };
  const stored = () => Object.keys(data).map((key) => key.replace('capture-edit:', '')).sort();
  const other = await save(pageMenu, { ...tab, id: 9 });
  state.openEditors = [editId];
  await save();
  const latest = await save();
  assert.deepEqual(stored(), [editId, latest, other].sort());
  // A confirmation without Edit also replaces the previous one.
  await save(selectionMenu);
  assert.deepEqual(stored(), [editId, other].sort());
  assert.deepEqual(await send(), { ok: true });
  await save();
  await handlers.tabRemoved(tab.id);
  assert.deepEqual(stored(), [other]);
});

test('parallel saves in a tab do not discard an edit that is about to be shown', async () => {
  const { handlers, data, state } = harness();
  const save = () => handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
  const latest = () => 'capture-edit:' + state.injections.at(-1).args[0].editId;
  await Promise.all([save(), save()]);
  assert.ok(data[latest()]);
  await save();
  assert.deepEqual(Object.keys(data), [latest()]);
});

test('allows one overlay save at a time and a retry after an ordinary failure', async () => {
  const { send, captures, state, tabs } = await savedPage();
  let release;
  state.writing = new Promise((resolve) => { release = resolve; });
  state.writeError = new Error('The Inbox changed before saving.');
  const first = send();
  assert.match((await send()).error, /already being saved/);
  release();
  assert.deepEqual(await first, { ok: false, error: 'The Inbox changed before saving.' });
  assert.equal(captures.length, 2);
  assert.equal(tabs.length, 0);
  state.writeError = null;
  assert.deepEqual(await send(), { ok: true });
});

test('moves the typed note to a recovery popup when access has to be restored', async () => {
  for (const code of ['permission', 'setup', 'helper']) {
    const { send, state, captures, lastDraft, tabs } = await savedPage();
    state.writeError = Object.assign(new Error('Allow access.'), { code });
    assert.deepEqual(await send(), { ok: false, recovering: true });
    assert.deepEqual(state.popups, [{ url: tabs[0], type: 'popup', width: 400, height: 264, focused: true }]);
    const { kind, text, record, error, sourceTabId } = lastDraft();
    assert.deepEqual({ kind, text, record, error, sourceTabId }, {
      kind: 'edit', text: 'Compare plans', record: '2026-12-20 Page title — https://example.com/',
      error: 'Allow access.', sourceTabId: tab.id,
    });
    assert.equal((await send()).ok, false);
    assert.equal(captures.length, 2);
  }
});

test('keeps the overlay note when recovery cannot hold it', async () => {
  const { send, state } = await savedPage();
  state.writeError = Object.assign(new Error('Allow access.'), { code: 'permission' });
  state.failStorage = true;
  assert.deepEqual(await send(), { ok: false, error: 'Allow access.' });
  state.failStorage = false;
  state.rejectPopup = true;
  state.rejectTab = () => true;
  assert.equal((await send()).ok, false);
  state.writeError = null;
  assert.deepEqual(await send(), { ok: true });
});

test('moves an edit to a popup once when the site blocks the inline editor', async () => {
  const { open, send, state, lastDraft, tabs, captures } = await savedPage();
  for (const [changes, sender] of [
    [{}, { id: 'wrong' }],
    [{}, { frameId: 4 }],
    [{ id: 'short' }],
  ]) assert.equal(await open(changes, sender), 'ignored');
  assert.equal((await open({}, { tab: { id: 99 } })).ok, false);
  assert.equal((await open({}, { documentId: 'document-2' })).ok, false);
  assert.equal(tabs.length, 0);
  state.rejectPopup = true;
  state.rejectTab = () => true;
  assert.match((await open()).error, /Could not open/);
  state.rejectPopup = false;
  assert.deepEqual(await open(), { ok: true });
  assert.equal(state.popups.length, 1);
  const { kind, record, text, error, sourceTabId } = lastDraft();
  assert.deepEqual({ kind, record, text, error, sourceTabId }, {
    kind: 'edit', record: '2026-12-20 Page title — https://example.com/',
    text: undefined, error: undefined, sourceTabId: tab.id,
  });
  assert.equal((await open()).ok, false);
  assert.equal((await send()).ok, false);
  assert.equal(captures.length, 1);
});

function makeElement(tag) {
  return {
    tag, style: {}, dataset: {}, attributes: {}, handlers: {}, isConnected: true, removed: false,
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, handler) { (this.handlers[name] ??= []).push(handler); },
    attachShadow(options) { this.shadow = { ...makeElement('shadow'), options, activeElement: null }; return this.shadow; },
    append() {},
    matches: () => false,
    getBoundingClientRect: () => ({ height: 123.4 }),
    focus() { globalThis.document.focused = this; },
    remove() { this.removed = true; this.isConnected = false; },
    async fire(name, event = {}) {
      const details = { stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; }, ...event };
      await Promise.all((this.handlers[name] ?? []).map((handler) => handler(details)));
      return details;
    },
  };
}

// Delivers synchronously, unlike a real channel.
class FakeChannel {
  constructor() {
    this.port1 = { onmessage: null, received: [] };
    this.port2 = { onmessage: null, received: [] };
    for (const [from, to] of [[this.port1, this.port2], [this.port2, this.port1]]) {
      from.postMessage = (data) => { to.received.push(data); to.onmessage?.({ data }); };
    }
  }
}

function replaceGlobals(t, values) {
  for (const [name, value] of Object.entries(values)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

// Runs the injected function against a minimal page and, by default, clicks Edit.
async function overlay(t, respond = () => ({ ok: true }), openEdit = true) {
  const { state, editId } = await savedPage();
  const pageHandlers = new Set();
  const created = [];
  const sent = [];
  const posted = [];
  const createElement = (tag) => {
    const element = makeElement(tag);
    if (tag === 'iframe') {
      element.contentWindow = { postMessage: (data, origin, [port]) => posted.push({ data, origin, port }) };
    }
    created.push(element);
    return element;
  };
  replaceGlobals(t, {
    document: { activeElement: makeElement('site-field'), documentElement: makeElement('html'), createElement },
    browser: { runtime: { sendMessage: async (message) => { sent.push(message); return respond(message); } } },
    MessageChannel: FakeChannel,
    window: {
      addEventListener(name, handler) {
        assert.equal(name, 'pagehide');
        pageHandlers.add(handler);
      },
      removeEventListener: (name, handler) => pageHandlers.delete(handler),
    },
    plainDoEditors: undefined,
    plainDoConfirmation: undefined,
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const [{ func: injected, args }] = state.injections;
  // Script injection transfers the function body without its module scope.
  const func = runInThisContext('(' + injected.toString() + ')');
  func(...args);
  const host = created.find(({ shadow }) => shadow);
  const find = (tag) => created.findLast((item) => item.tag === tag);
  const button = (text) => created.findLast((item) => item.tag === 'button' && item.textContent === text);
  if (openEdit) await button('Edit').fire('click');
  return {
    host, find, button, sent, posted, editId, created, frame: find('iframe'),
    hosts: () => created.filter(({ shadow }) => shadow),
    leave: () => { for (const handler of [...pageHandlers]) handler(); },
    show: (changes) => func({ ...args[0], ...changes }),
  };
}

test('a confirmation with Edit waits until its Close button is used', async (t) => {
  const { host, button, sent } = await overlay(t, undefined, false);
  t.mock.timers.tick(24 * 60 * 60 * 1000);
  await host.fire('mouseleave');
  await host.fire('focusout');
  assert.equal(host.removed, false);
  const close = button('×');
  assert.equal(close.type, 'button');
  assert.equal(close.attributes['aria-label'], 'Close');
  // Focus returns to the field the user left, not the one focused when the page was saved.
  const field = makeElement('later-field');
  await host.fire('focusin', { relatedTarget: field });
  await close.fire('click');
  assert.equal(host.removed, true);
  assert.equal(document.focused, field);
  assert.deepEqual(sent, []);
});

test('a confirmation without actions still closes by itself, but not under the pointer', async (t) => {
  const { show, hosts } = await overlay(t, undefined, false);
  show({ editId: undefined });
  const first = hosts().at(-1);
  t.mock.timers.tick(4499);
  assert.equal(first.removed, false);
  t.mock.timers.tick(1);
  assert.equal(first.removed, true);
  show({ editId: undefined });
  const second = hosts().at(-1);
  second.matches = () => true;
  t.mock.timers.tick(4500);
  assert.equal(second.removed, false);
  second.matches = () => false;
  await second.fire('mouseleave');
  assert.equal(second.removed, true);
  assert.equal(document.focused, undefined);
});

test('a new confirmation replaces the previous one, but never an open editor', async (t) => {
  const { host, show, hosts, button, editId } = await overlay(t);
  const removed = () => hosts().map((item) => item.removed);
  assert.deepEqual(show({ editId: 'second' }), [editId]);
  assert.deepEqual(show({ editId: 'third' }), [editId]);
  assert.deepEqual(removed(), [false, true, false]);
  await button('Edit').fire('click');
  assert.deepEqual(show({ editId: 'fourth' }), [editId, 'third']);
  assert.deepEqual(removed(), [false, true, false, false]);
  assert.match(hosts().at(-1).style.cssText, /;top:calc/);
  await host.fire('keydown', { key: 'Escape' });
  assert.deepEqual(show({ editId: 'fifth' }), ['third']);
  assert.match(hosts().at(-1).style.cssText, /;bottom:16px/);
});

test('leaving the page closes a waiting confirmation and keeps an open editor', async (t) => {
  const { show, hosts, leave } = await overlay(t);
  show();
  leave();
  assert.deepEqual(hosts().map(({ removed }) => removed), [false, true]);
});

test('Edit opens the packaged frame and gives it the ID only through a message to the extension origin', async (t) => {
  const { host, frame, posted, editId, created, sent } = await overlay(t);
  assert.equal(host.shadow.options.mode, 'closed');
  assert.equal(frame.src, editorUrl);
  assert.equal(created.some(({ tag }) => ['input', 'form', 'textarea'].includes(tag)), false);
  assert.deepEqual(posted, []);
  await frame.fire('load');
  const [{ data, origin, port }] = posted;
  assert.deepEqual(data, { type: 'plain-do-edit', id: editId });
  assert.equal(origin, 'chrome-extension://example');
  const visible = created.map(({ contentWindow, handlers, shadow, ...rest }) => rest);
  assert.equal(JSON.stringify(visible).includes(editId), false);
  assert.equal(frame.style.visibility, undefined);
  port.postMessage({ type: 'ready', height: 124 });
  assert.equal(frame.style.visibility, 'visible');
  assert.equal(frame.style.height, '124px');
  assert.equal(document.focused, frame);
  assert.deepEqual(port.received, [{ type: 'focus' }]);
  t.mock.timers.tick(60000);
  assert.equal(host.removed, false);
  assert.equal(frame.removed, false);
  port.postMessage({ type: 'resize', height: 9999 });
  assert.equal(frame.style.height, '320px');
  port.postMessage({ type: 'close' });
  assert.equal(host.removed, true);
  assert.equal(document.focused, document.activeElement);
  assert.deepEqual(sent, []);
});

test('a frame that never becomes ready is replaced by the popup', async (t) => {
  const { host, frame, sent, editId } = await overlay(t);
  // A blocked frame can still fire load, but nothing answers.
  await frame.fire('load');
  t.mock.timers.tick(1999);
  assert.deepEqual(sent, []);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(frame.removed, true);
  assert.deepEqual(sent, [{ type: 'plain-do-open-edit', id: editId }]);
  assert.equal(host.removed, true);
});

test('Edit can be retried if neither the frame nor the popup opens', async (t) => {
  const { host, find, button, frame, posted, show } = await overlay(t, () => ({ ok: false, error: 'No window.' }));
  t.mock.timers.tick(2000);
  await flush();
  assert.equal(host.removed, false);
  assert.equal(find('span').textContent, 'No window.');
  const edit = button('Edit');
  assert.equal(document.focused, edit);
  show();
  assert.equal(host.removed, false);
  await edit.fire('click');
  assert.notEqual(find('iframe'), frame);
  await find('iframe').fire('load');
  posted[0].port.postMessage({ type: 'ready', height: 124 });
  assert.equal(find('iframe').style.visibility, 'visible');
});

test('Escape closes an editor that is still opening, and a later capture does not cover it', async (t) => {
  const { host, sent, show, created } = await overlay(t);
  assert.equal((await host.fire('keydown', { key: 'j' })).stopped, true);
  assert.equal(host.removed, false);
  show();
  assert.match(created.filter(({ shadow }) => shadow)[1].style.cssText, /;top:16px/);
  await host.fire('keydown', { key: 'Escape', isComposing: true });
  assert.equal(host.removed, false);
  await host.fire('keydown', { key: 'Escape' });
  assert.equal(host.removed, true);
  t.mock.timers.tick(2000);
  await flush();
  assert.deepEqual(sent, []);
});

let editorCount = 0;

// Runs the real inline editor script. Any message to the site's window fails the test.
async function inlineEditor(t, respond = () => ({ ok: true })) {
  const elements = {};
  const listeners = {};
  const sent = [];
  const site = { postMessage() { assert.fail('The editor must not message the site.'); } };
  const page = Object.assign(makeElement('document'), {
    body: makeElement('body'),
    querySelector: (selector) => elements[selector] ??= makeElement(selector),
  });
  replaceGlobals(t, {
    document: page,
    parent: site,
    addEventListener: (name, handler) => { listeners[name] = handler; },
    browser: { runtime: { sendMessage: async (message) => { sent.push(message); return respond(message); } } },
  });
  await import('../src/inline.js?editor=' + editorCount++);
  const { port1, port2 } = new FakeChannel();
  const start = (changes = {}) =>
    listeners.message({ source: site, data: { type: 'plain-do-edit', id: 'one-use' }, ports: [port2], ...changes });
  return { elements, page, sent, start, port: port1, form: elements['#edit'], note: elements['#note'] };
}

test('the inline editor starts once, only for its parent, and saves through the extension', async (t) => {
  const { start, port, form, note, sent } = await inlineEditor(t);
  await form.fire('submit');
  start({ source: {} });
  start({ data: null });
  start({ ports: [] });
  assert.deepEqual(port.received, []);
  assert.deepEqual(sent, []);
  start();
  start({ data: { type: 'plain-do-edit', id: 'other' } });
  assert.deepEqual(port.received, [{ type: 'ready', height: 124 }]);
  port.postMessage({ type: 'focus' });
  assert.equal(document.focused, note);
  note.value = 'Compare plans';
  await form.fire('submit');
  assert.deepEqual(sent, [{ type: 'plain-do-save-edit', id: 'one-use', text: 'Compare plans' }]);
  assert.equal(port.received.at(-1).type, 'close');
  assert.equal(JSON.stringify(port.received).includes('Compare plans'), false);
});

test('the inline editor keeps its text on failure and ignores repeated saves', async (t) => {
  let answer = { ok: false, error: 'Inbox changed.' };
  const { start, port, form, note, sent, elements, page } = await inlineEditor(t, () => {
    if (!answer) throw new Error('Reloaded');
    return answer;
  });
  start();
  note.value = 'Compare plans';
  // Everything here runs before the first save finishes.
  await Promise.all([
    form.fire('submit'),
    form.fire('submit'),
    page.fire('keydown', { key: 'Escape' }),
    elements['#cancel'].fire('click'),
  ]);
  assert.equal(sent.length, 1);
  assert.equal(note.value, 'Compare plans');
  assert.equal(note.readOnly, false);
  assert.equal(elements['#status'].textContent, 'Inbox changed.');
  answer = null;
  await form.fire('submit');
  assert.equal(elements['#status'].textContent, 'Could not save the note. Try again.');
  assert.equal(port.received.some(({ type }) => type === 'close'), false);
  answer = { ok: false, recovering: true };
  await form.fire('submit');
  assert.equal(port.received.at(-1).type, 'close');
});

test('Cancel and Escape close the inline editor without saving', async (t) => {
  const { start, port, page, elements, sent } = await inlineEditor(t);
  start();
  await page.fire('keydown', { key: 'Escape', isComposing: true });
  await page.fire('keydown', { key: 'j' });
  assert.equal(port.received.length, 1);
  await page.fire('keydown', { key: 'Escape' });
  await elements['#cancel'].fire('click');
  assert.deepEqual(port.received.slice(1).map(({ type }) => type), ['close', 'close']);
  assert.deepEqual(sent, []);
});

test('both manifests expose only the inline editor page to sites', async () => {
  for (const name of ['chrome', 'firefox']) {
    const manifest = JSON.parse(await readFile(new URL(`../${name}/manifest.json`, import.meta.url), 'utf8'));
    assert.deepEqual(manifest.web_accessible_resources, [
      { resources: ['inline.html'], matches: ['http://*/*', 'https://*/*'] },
    ]);
  }
});

test('uses the selection frame URL, strips credentials and preserves paragraphs', async () => {
  const { handlers, captures, state, tabs } = harness();
  const selection = ' selected\n\nanother paragraph ';
  await handlers.menu({
    menuItemId: selectionMenu, pageUrl: tab.url,
    selectionText: selection, frameUrl: 'https://user:password@embed.example.com/frame#section',
  }, tab);
  assert.deepEqual(captures, [{
    kind: 'selection', title: 'Page title', selection, url: 'https://embed.example.com/frame#section',
  }]);
  assert.equal(state.injections[0].args[0].message, 'Note saved · Added to Inbox');
  assert.equal(state.injections[0].args[0].editId, undefined);
  assert.equal(tabs.length, 0);
});

test('opens setup with the original capture and retries only the Inbox reminder after a partial save', async () => {
  const { handlers, captures, lastDraft, state } = harness();
  state.writeError = Object.assign(new Error('Choose a collection.'), { code: 'setup' });
  await handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
  assert.equal(lastDraft().kind, 'page');
  assert.equal(lastDraft().error, 'Choose a collection.');
  assert.equal(lastDraft().sourceTabId, tab.id);
  assert.equal(state.popups[0].type, 'popup');
  assert.deepEqual(state.created, []);
  state.writeError = Object.assign(new Error('Inbox failed.'), { code: 'partial', path: 'files/clips/clip.md', collectionId: 'original' });
  await handlers.menu({ menuItemId: selectionMenu, pageUrl: tab.url, selectionText: 'Full selection' }, tab);
  assert.equal(captures[1].selection, 'Full selection');
  assert.equal(lastDraft().kind, 'note-link');
  assert.equal(lastDraft().path, 'files/clips/clip.md');
  assert.equal(lastDraft().collectionId, 'original');
  assert.equal(lastDraft().selection, undefined);
});

test('ignores restricted URLs and falls back to the badge when injection is unavailable', async () => {
  const { handlers, captures, tabs, state, data } = harness();
  await handlers.menu({ menuItemId: pageMenu }, { ...tab, url: 'about:config' });
  await handlers.menu({ menuItemId: selectionMenu, selectionText: ' ' }, tab);
  assert.equal(captures.length, 0);
  state.injectionError = true;
  await handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
  assert.deepEqual(state.badges, [{ tabId: tab.id, text: '✓' }]);
  assert.deepEqual(data, {});
  await handlers.toolbar(tab);
  assert.equal(state.popups.at(-1).url, 'chrome-extension://example/capture.html');
  state.rejectPopup = true;
  await handlers.toolbar(tab);
  assert.deepEqual(state.created, [{ url: 'chrome-extension://example/capture.html' }]);
  assert.equal(tabs.length, 2);
});

test('shows a recovery error if session storage cannot hold a failed capture', async () => {
  const { handlers, tabs, state } = harness();
  state.failStorage = true;
  state.writeError = new Error('No directory.');
  await handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
  assert.equal(new URL(tabs[0]).searchParams.get('error'), 'draft-unavailable');
});

test('without popups, opens the draft in a tab even when the source tab or window is gone', async () => {
  for (const [rejectTab, attempts] of [
    [() => false, 1],
    [(options) => options.openerTabId !== undefined, 2],
    [(options) => options.windowId !== undefined, 3],
  ]) {
    const { handlers, tabs, state, lastDraft } = harness();
    state.rejectPopup = true;
    state.rejectTab = rejectTab;
    state.writeError = new Error('No directory.');
    await handlers.menu({ menuItemId: pageMenu, pageUrl: tab.url }, tab);
    assert.equal(state.created.length, attempts);
    assert.equal(tabs.length, 1);
    assert.equal(lastDraft().kind, 'page');
  }
});

let pageCount = 0;
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const saved = { ok: true, result: { status: 'saved' } };

// Runs the real capture page script against a minimal page and browser API.
async function capturePage(t, { draft, response = saved, sourceWindow = 3, tabCount = 2, removeError = false, windowType = 'normal', collection = { name: 'GTD' } }) {
  const elements = {};
  const calls = [];
  const saves = [];
  const element = () => ({
    dataset: {},
    handlers: {},
    classList: { toggle() {} },
    prepend(child) { child.parentElement = this; },
    append(child) { child.parentElement = this; },
    focus() {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
  });
  const id = '00000000-0000-4000-8000-000000000000';
  const data = {};
  if (draft) data['capture:' + id] = { title: 'Page title', url: tab.url, expiresAt: Date.now() + 60000, ...draft };
  const previous = globalThis.browser;
  globalThis.document = { querySelector: (selector) => elements[selector] ??= element() };
  globalThis.location = { search: draft ? '?draft=' + id : '' };
  globalThis.browser = {
    runtime: {
      sendNativeMessage: async (host, { op, capture }) => {
        if (op !== 'quickSave') return { ok: true, result: collection };
        saves.push(capture);
        return response;
      },
    },
    storage: {
      session: {
        get: async (key) => ({ [key]: data[key] }),
        set: async (values) => { Object.assign(data, values); },
        remove: async (key) => { delete data[key]; },
      },
    },
    tabs: {
      getCurrent: async () => ({ id: 20, windowId: 3 }),
      query: async () => Array(tabCount).fill({}),
      update: async (tabId, options) => {
        calls.push(['update', tabId, options]);
        if (sourceWindow === null) throw new Error('No tab with that id');
        return { id: tabId, windowId: sourceWindow };
      },
      remove: async (tabId) => {
        calls.push(['remove', tabId]);
        if (removeError) throw new Error('Cannot close');
      },
    },
    windows: {
      getCurrent: async () => ({ id: 3, type: windowType, state: 'normal', tabs: Array(tabCount), width: 400 }),
      get: async (id) => ({ id, type: windowType }),
      update: async (windowId, options) => { calls.push([options.focused ? 'focus' : 'resize', windowId, options]); },
    },
  };
  t.after(() => {
    globalThis.browser = previous;
    delete globalThis.document;
    delete globalThis.location;
  });
  await import('../src/capture.js?page=' + pageCount++);
  await settle();
  const submit = async () => {
    elements['#capture'].handlers.submit({ preventDefault() {} });
    await settle();
  };
  return { calls, data, elements, saves, submit };
}

const activate = ['update', tab.id, { active: true }];
const close = ['remove', 20];

test('only a standalone popup fits the content and accounts for its borders once', async (t) => {
  let resize;
  replaceGlobals(t, {
    window: { outerWidth: 400, innerWidth: 384, outerHeight: 264, innerHeight: 223 },
    screen: { availHeight: 768 },
    ResizeObserver: class {
      constructor(callback) { resize = callback; }
      observe() {}
    },
  });
  await capturePage(t, { tabCount: 1 });
  await capturePage(t, { windowType: 'popup', tabCount: 2 });
  assert.equal(resize, undefined);
  const page = await capturePage(t, { windowType: 'popup', tabCount: 1 });
  let height = 229.4;
  page.elements.main.getBoundingClientRect = () => ({ height });
  resize();
  resize();
  height = 1000;
  resize();
  height = 206;
  resize();
  assert.deepEqual(page.calls, [
    ['resize', 3, { width: 416, height: 271 }],
    ['resize', 3, { height: 768 }],
    ['resize', 3, { height: 247 }],
  ]);
});

test('a missing collection offers setup, and a permission retry names the destination', async (t) => {
  const missing = await capturePage(t, { draft: { kind: 'page' }, collection: null });
  assert.equal(missing.elements['#choose'].hidden, false);
  assert.equal(missing.elements['#save'].hidden, true);
  const page = await capturePage(t, { draft: { kind: 'page', error: 'Access denied', errorCode: 'permission' } });
  assert.equal(page.elements['#destination'].hidden, true);
  assert.equal(page.elements['#save'].textContent, 'Retry');
  assert.equal(page.elements['#status'].textContent, 'Choose Retry, then allow access to GTD.');
  assert.equal(page.elements['#notice-folder'].textContent, 'GTD');
});

test('cancelling an edit drops only the draft and returns without writing', async (t) => {
  const page = await capturePage(t, { draft: { kind: 'edit', sourceTabId: tab.id } });
  assert.equal(page.elements['#cancel'].hidden, false);
  await page.elements['#cancel'].handlers.click();
  await page.submit();
  assert.deepEqual(page.data, {});
  assert.deepEqual(page.saves, []);
  assert.deepEqual(page.calls, [activate, close]);
});

for (const kind of ['page', 'selection', 'note-link', 'edit']) {
  test('returns to the source and closes a saved ' + kind + ' draft', async (t) => {
    const page = await capturePage(t, { draft: { kind, sourceTabId: tab.id, collectionId: 'original' } });
    assert.deepEqual(page.calls, []);
    await page.submit();
    assert.deepEqual(page.calls, [activate, close]);
    assert.deepEqual(page.data, {});
  });
}

test('focuses the window of a source tab that has moved', async (t) => {
  const page = await capturePage(t, { draft: { kind: 'page', sourceTabId: tab.id }, sourceWindow: 7 });
  await page.submit();
  assert.deepEqual(page.calls, [activate, ['focus', 7, { focused: true }], close]);
});

test('a recovery popup restores the typed note, then returns focus to the site and closes', async (t) => {
  const popup = { tabCount: 1, windowType: 'popup' };
  const draft = { kind: 'edit', record: 'Original', text: 'Compare plans', error: 'Allow access.', sourceTabId: tab.id };
  const page = await capturePage(t, { ...popup, draft, sourceWindow: 7 });
  assert.equal(page.elements['#note'].value, 'Compare plans');
  assert.equal(page.elements['#status'].textContent, 'Allow access.');
  await page.submit();
  assert.equal(page.saves[0].text, 'Compare plans');
  assert.equal(page.saves[0].record, 'Original');
  assert.deepEqual(page.calls, [activate, ['focus', 7, { focused: true }], close]);
  const orphan = await capturePage(t, { ...popup, draft, sourceWindow: null });
  await orphan.submit();
  assert.deepEqual(orphan.calls, [activate, close]);
});

test('closes a saved draft without its source, but never the only tab in a window', async (t) => {
  const stale = { draft: { kind: 'page', sourceTabId: tab.id }, sourceWindow: null };
  const page = await capturePage(t, stale);
  await page.submit();
  assert.deepEqual(page.calls, [activate, close]);
  const missing = await capturePage(t, { draft: { kind: 'page' } });
  await missing.submit();
  assert.deepEqual(missing.calls, [close]);
  const only = await capturePage(t, { ...stale, tabCount: 1 });
  await only.submit();
  assert.deepEqual(only.calls, [activate]);
  assert.equal(only.elements['#status'].textContent, 'Saved to Inbox.');
});

test('keeps the saved confirmation if the draft tab cannot close', async (t) => {
  const page = await capturePage(t, { draft: { kind: 'page', sourceTabId: tab.id }, removeError: true });
  await page.submit();
  assert.equal(page.elements['#status'].textContent, 'Saved to Inbox.');
  assert.equal(page.elements['#status'].dataset.error, 'false');
});

test('a concurrent save keeps the recovery filename visible after reopening a note draft', async (t) => {
  const response = {
    ok: false, code: 'recovery', error: 'Review inbox-backup before retrying.',
    path: 'files/clips/clip.md', collectionId: 'original',
  };
  const page = await capturePage(t, { draft: { kind: 'selection', selection: 'Excerpt' }, response });
  await page.submit();
  assert.equal(page.elements['#status'].textContent, response.error);
  const [draft] = Object.values(page.data);
  assert.equal(draft.kind, 'note-link');
  assert.equal(draft.collectionId, 'original');
  assert.equal(draft.selection, undefined);
  const next = await capturePage(t, { draft });
  assert.equal(next.elements['#status'].textContent, response.error);
});

test('keeps settings, failed saves and partial saves open', async (t) => {
  const settings = await capturePage(t, {});
  await settings.elements['#choose'].handlers.click();
  await settings.submit();
  assert.deepEqual(settings.calls, []);
  const draft = { kind: 'selection', sourceTabId: tab.id, selection: 'Excerpt' };
  const failed = await capturePage(t, { draft, response: { ok: false, error: 'Disk full.' } });
  await failed.submit();
  assert.deepEqual(failed.calls, []);
  assert.equal(failed.elements['#status'].textContent, 'Disk full.');
  const partial = await capturePage(t, { draft, response: { ok: false, code: 'partial', path: 'files/clips/clip.md', collectionId: 'original' } });
  await partial.submit();
  assert.deepEqual(partial.calls, []);
  const [stored] = Object.values(partial.data);
  assert.equal(partial.elements['#status'].dataset.error, 'false');
  assert.equal(partial.elements['#save'].textContent, 'Add to Inbox');
  assert.equal(stored.kind, 'note-link');
  assert.equal(stored.collectionId, 'original');
  assert.equal(stored.selection, undefined);
  const retry = await capturePage(t, { draft: stored, response: { ok: false, code: 'conflict', error: 'Choose original.' } });
  await retry.submit();
  assert.equal(retry.saves[0].kind, 'bound-note-link');
  assert.equal(retry.saves[0].collectionId, 'original');
  assert.equal(retry.elements['#choose'].hidden, false);
  assert.equal(stored.sourceTabId, tab.id);
});
