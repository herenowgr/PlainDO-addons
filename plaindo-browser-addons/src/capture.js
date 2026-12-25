import { chooseNoteFolder, connectCollection, getCollection, quickSave } from './storage.js';

const browser = globalThis.browser ?? globalThis.chrome;
const heading = document.querySelector('h1');
const destination = document.querySelector('#destination');
const collectionName = document.querySelector('#collection-name');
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

function render() {
  const isEdit = draft?.kind === 'edit';
  const isLink = draft?.kind === 'note-link';
  heading.textContent = isEdit ? 'Edit Inbox entry' : isLink ? 'Add note to Inbox' :
    draft?.kind === 'selection' ? 'Save selection as note' : draft ? 'Save page to Inbox' : 'PlainDo Quick Capture';
  collectionName.textContent = collection?.name ?? 'Choose your GTD.txt collection';
  choose.textContent = collection ? 'Change collection' : 'Choose collection';
  destination.hidden = Boolean(draft && collection && !draft.error && !finished);
  preferences.hidden = Boolean(draft) || !collection;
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
  save.disabled = busy || !collection;
  save.textContent = isEdit ? 'Save changes' : isLink ? 'Add to Inbox' :
    draft?.kind === 'selection' ? 'Save note' : 'Save to Inbox';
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
    if (error.code === 'partial' && error.path) {
      draft = { ...draft, kind: 'note-link', path: error.path };
      if (key) await browser.storage.session.set({ [key]: draft }).catch(() => {});
      message('The note was saved. Add its link to Inbox to finish.', true);
    } else {
      draft = { ...draft, error: error.message };
      message(error.message, true);
    }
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
    message(error.message, true);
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

async function initialize() {
  try {
    if (key) {
      const stored = (await browser.storage.session.get(key))[key];
      if (stored?.expiresAt > Date.now()) {
        draft = stored;
        note.value = stored.text ?? '';
        if (stored.error) message(stored.error, true);
      } else {
        message('This capture expired. Use the context menu on the original page again.', true);
      }
    } else if (query.get('error')) {
      message('The capture could not be opened. Try again from the original page.', true);
    }
    collection = await getCollection();
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    render();
    if (draft?.kind === 'edit') note.focus();
  }
}

void initialize();
