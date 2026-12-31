import { chooseNoteFolder, connectCollection, getCollection, quickSave } from './storage.js';

const browser = globalThis.browser ?? globalThis.chrome;
const heading = document.querySelector('h1');
const setup = document.querySelector('#setup');
const destination = document.querySelector('#destination');
const collectionName = document.querySelector('#collection-name');
const noticeFolder = document.querySelector('#notice-folder');
const choose = document.querySelector('#choose');
const preferences = document.querySelector('#preferences');
const folder = document.querySelector('#note-folder');
const changeFolder = document.querySelector('#change-folder');
const form = document.querySelector('#capture');
const source = document.querySelector('#source');
const sourceTitle = document.querySelector('#source-title');
const sourceUrl = document.querySelector('#source-url');
const noteField = document.querySelector('#note-field');
const note = document.querySelector('#note');
const actions = document.querySelector('.actions');
const cancel = document.querySelector('#cancel');
const status = document.querySelector('#status');
const save = document.querySelector('#save');

const query = new URLSearchParams(location.search);
const id = query.get('draft');
const key = id && /^[a-f0-9-]{36}$/u.test(id) ? `capture:${id}` : null;
let draft;
let collection;
let busy = true;
let finished = false;

function message(value, error = false) {
  status.textContent = value;
  status.dataset.error = String(error);
}

function showProblem(text, code) {
  if (code === 'partial' && draft?.kind === 'note-link') {
    message('The note was saved. Add its link to Inbox to finish.');
  } else if (code === 'helper' && !collection) {
    message('Install the PlainDo helper, then choose your collection.', true);
  } else if (code === 'permission' && collection && draft?.kind === 'page') {
    message(`Choose Retry, then allow access to ${collection.name}.`, true);
  } else {
    message(text, true);
  }
}

function render() {
  const isEdit = draft?.kind === 'edit';
  const isLink = draft?.kind === 'note-link';
  const settings = !draft && Boolean(collection);
  const canSave = Boolean(draft && collection && !finished);
  heading.textContent = isEdit ? 'Edit Inbox entry' : isLink ? 'Add note to Inbox' :
    draft?.kind === 'selection' ? 'Save selection as note' : draft ? 'Save page to Inbox' : 'PlainDo Quick Capture';
  setup.hidden = Boolean(draft || collection || status.textContent);
  collectionName.textContent = collection?.name ?? '';
  if (noticeFolder) noticeFolder.textContent = collection?.name ?? 'your collection';
  if (settings && choose.parentElement !== destination) destination.append(choose);
  if (!settings && choose.parentElement !== actions) actions.prepend(choose);
  choose.textContent = collection ? 'Change collection' : 'Choose collection';
  choose.classList.toggle('primary', !collection);
  choose.hidden = finished || (canSave && (!draft.error || (isLink && draft.errorCode !== 'conflict') || isEdit));
  destination.hidden = preferences.hidden = !settings;
  folder.textContent = collection?.folder ?? 'files/clips/';
  changeFolder.disabled = busy || !collection;
  choose.disabled = busy;
  form.hidden = !draft || finished;
  source.hidden = !draft;
  sourceTitle.textContent = draft?.title ?? '';
  sourceUrl.textContent = draft?.url ?? '';
  sourceUrl.hidden = !draft?.url;
  noteField.hidden = !isEdit;
  note.readOnly = busy;
  cancel.hidden = !isEdit || finished;
  cancel.disabled = busy;
  save.hidden = !canSave;
  save.disabled = busy || !canSave;
  save.textContent = isEdit ? 'Save changes' : isLink ? 'Add to Inbox' :
    draft?.error ? 'Retry' : draft?.kind === 'selection' ? 'Save note' : 'Save to Inbox';
}

// Options and the fallback tab share this document. Resize only a standalone capture popup.
async function fitPopup() {
  const current = await browser.windows.getCurrent({ populate: true });
  if (current.type !== 'popup' || current.state !== 'normal' || current.tabs?.length !== 1) return;
  const frame = Math.max(0, window.outerHeight - window.innerHeight);
  const border = window.outerWidth - window.innerWidth;
  const main = document.querySelector('main');
  let lastHeight;
  const observer = new ResizeObserver(() => {
    const height = Math.min(screen.availHeight, Math.ceil(main.getBoundingClientRect().height + frame));
    if (height === lastHeight) return;
    const size = { height };
    // Include the window borders once, leaving manual resizes and browser zoom alone.
    if (!lastHeight && current.width === 400 && border > 0 && border <= 32) size.width = 400 + border;
    lastHeight = height;
    browser.windows.update(current.id, size).catch(() => observer.disconnect());
  });
  observer.observe(main);
}

async function returnToSource() {
  let returned = false;
  try {
    const current = await browser.tabs.getCurrent();
    if (draft.sourceTabId !== undefined) {
      try {
        const source = await browser.tabs.update(draft.sourceTabId, { active: true });
        returned = Boolean(source);
        if (source && source.windowId !== current.windowId) {
          await browser.windows.update(source.windowId, { focused: true });
        }
      } catch {
        // The source tab is gone. The browser selects another tab when this one closes.
      }
    }
    // Without a source, closing the only tab would close a whole browser window. A capture popup can always close.
    if (!returned && (await browser.tabs.query({ windowId: current.windowId })).length < 2
      && (await browser.windows.get(current.windowId)).type !== 'popup') return;
    await browser.tabs.remove(current.id);
  } catch {
    // The entry is saved. Leave its confirmation visible if the tab cannot close.
  }
}

async function saveDraft() {
  if (!draft || busy || finished || !collection) return;
  busy = true;
  message('Saving…');
  render();
  try {
    const result = await quickSave(draft.kind === 'edit' ? { ...draft, text: note.value } : draft, { prompt: true });
    finished = true;
    if (key) await browser.storage.session.remove(key).catch(() => {});
    message(result.status === 'duplicate' ? 'Already saved to Inbox today.' :
      result.path ? `Saved ${result.path} · Added to Inbox.` : 'Saved to Inbox.');
    await returnToSource();
  } catch (error) {
    if (['partial', 'recovery'].includes(error.code) && error.path) {
      const { title, url, sourceTabId, expiresAt } = draft;
      draft = {
        kind: 'note-link', title, url, sourceTabId, expiresAt, path: error.path,
        collectionId: error.collectionId, error: error.message, errorCode: error.code,
      };
      if (key) await browser.storage.session.set({ [key]: draft }).catch(() => {});
    } else {
      draft = { ...draft, error: error.message, errorCode: error.code };
    }
    showProblem(error.message, error.code);
  } finally {
    busy = false;
    render();
  }
}

choose.addEventListener('click', async () => {
  busy = true;
  render();
  message('');
  try {
    const selection = await connectCollection();
    if (selection) {
      collection = selection;
      message('Collection connected.');
    }
  } catch (error) {
    showProblem(error.message, error.code);
  } finally {
    busy = false;
    render();
  }
});

changeFolder.addEventListener('click', async () => {
  busy = true;
  render();
  message('');
  try {
    const selection = await chooseNoteFolder();
    if (selection) {
      collection = selection;
      message('Note folder updated.');
    }
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    render();
  }
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void saveDraft();
});

cancel.addEventListener('click', async () => {
  if (busy || finished || draft?.kind !== 'edit') return;
  finished = true;
  render();
  message('Edit cancelled.');
  if (key) await browser.storage.session.remove(key).catch(() => {});
  await returnToSource();
});

async function initialize() {
  try {
    if (key) {
      const stored = (await browser.storage.session.get(key))[key];
      if (stored?.expiresAt > Date.now()) {
        draft = stored;
        note.value = stored.text ?? '';
      } else {
        message('This capture expired. Use the context menu on the original page again.', true);
      }
    } else if (query.get('error')) {
      message('The capture could not be opened. Try again from the original page.', true);
    }
    collection = await getCollection();
    if (draft?.error) showProblem(draft.error, draft.errorCode);
  } catch (error) {
    showProblem(error.message, error.code);
  } finally {
    busy = false;
    render();
    if (draft?.kind === 'edit') note.focus();
    void fitPopup().catch(() => {}); // Window controls are optional. The page can always scroll.
  }
}

void initialize();
