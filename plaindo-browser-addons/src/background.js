import { quickSave } from './storage.js';
import { showFeedback } from './feedback.js';

const pageMenu = 'plaindo-save-page';
const selectionMenu = 'plaindo-save-selection';
const draftPrefix = 'capture:';
const editPrefix = 'capture-edit:';
const draftLifetime = 30 * 60 * 1000;
const patterns = ['http://*/*', 'https://*/*'];
const noteLimit = 240; // Matches the note fields in capture.html and inline.html.
const editorPage = 'inline.html';
// These failures need an extension page, where the user can grant access or reconnect.
const recoverable = new Set(['setup', 'permission', 'helper']);

function webUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    url.username = '';
    url.password = '';
    return url.href;
  } catch {
    return '';
  }
}

function gmailConversation(address) {
  return /^\/mail\/u\/\d+\/$/u.test(address.pathname) &&
    /^#(?:inbox\/|(?:label|search)\/[^/?&]+\/)(?:[a-f0-9]{16}|[A-Za-z0-9_-]{20,})(?:[?&].*)?$/u.test(address.hash);
}

function makeCapture(info, tab, chrome) {
  const selection = info.menuItemId === selectionMenu ? info.selectionText : undefined;
  if (info.menuItemId !== pageMenu && (typeof selection !== 'string' || !selection.trim())) return undefined;
  const tabUrl = webUrl(tab?.url);
  let url = (selection && webUrl(info.frameUrl)) || webUrl(info.pageUrl) || tabUrl;
  if (!url) return undefined;
  let title = tab?.title?.trim() || url;
  if (selection !== undefined) return { kind: 'selection', title, url, selection };
  if (chrome && url.startsWith('https://mail.google.com/mail/u/')) {
    // Keep the observed conversation address, including its account slot and fragment.
    if (!url.includes('#') && tabUrl.startsWith(`${url}#`) && gmailConversation(new URL(tabUrl))) url = tabUrl;
    if (gmailConversation(new URL(url))) {
      title = /^(.+?)\s+-\s+[^\s@]+@[^\s@]+\s+-\s+Gmail$/u.exec(title)?.[1]?.trim() || title;
    }
  }
  return { kind: 'page', title, url };
}

async function storeCapture(browser, prefix, value) {
  const now = Date.now();
  const storage = browser.storage.session;
  const stored = await storage.get(null);
  const stale = Object.entries(stored)
    .filter(([key, data]) => key.startsWith(draftPrefix) && data?.expiresAt <= now)
    .map(([key]) => key);
  if (stale.length) await storage.remove(stale);
  const id = crypto.randomUUID();
  await storage.set({ [prefix + id]: value });
  return id;
}

// Edits have no deadline. They last until a later save in the tab finds them unused, or until the tab closes.
async function tabEdits(browser, tabId) {
  const stored = await browser.storage.session.get(null);
  return Object.entries(stored).filter(([key, entry]) => key.startsWith(editPrefix) && entry?.tabId === tabId);
}

async function openPage(browser, path, source) {
  const url = browser.runtime.getURL(path);
  try {
    return await browser.windows.create({ url, type: 'popup', width: 400, height: 264, focused: true });
  } catch {
    // Use a tab where popup windows are unavailable.
  }
  if (source) {
    const { id: openerTabId, windowId } = source;
    // The source tab may have closed or moved to another window since the capture.
    for (const placement of [{ windowId, openerTabId }, { windowId }]) {
      try {
        return await browser.tabs.create({ url, ...placement });
      } catch {
        // Try again with fewer requirements.
      }
    }
  }
  return browser.tabs.create({ url });
}

// Returns whether the opened page holds the capture.
async function openCapture(browser, capture, source) {
  let id;
  try {
    id = await storeCapture(browser, draftPrefix, {
      ...capture, sourceTabId: source?.id, expiresAt: Date.now() + draftLifetime,
    });
  } catch {
    // When storage is full, open settings with a visible recovery error.
    await openPage(browser, 'capture.html?error=draft-unavailable', source);
    return false;
  }
  try {
    await openPage(browser, 'capture.html?draft=' + id, source);
    return true;
  } catch (error) {
    await browser.storage.session.remove(draftPrefix + id);
    throw error;
  }
}

async function notify(browser, tab, result, capture) {
  if (tab?.id === undefined) return;
  const duplicate = result.status === 'duplicate';
  const message = duplicate ? 'Already saved to Inbox today.' :
    capture.kind === 'selection' ? 'Note saved · Added to Inbox' : 'Saved to Inbox';

  const details = { message };
  if (capture.kind === 'page' && result.record) {
    try {
      details.editId = await storeCapture(browser, editPrefix, {
        capture: {
          kind: 'edit', title: capture.title, url: capture.url, record: result.record,
          ...(result.collectionId && { collectionId: result.collectionId }),
        },
        tabId: tab.id,
      });
      details.frameUrl = browser.runtime.getURL(editorPage);
      details.frameOrigin = details.frameUrl.slice(0, -editorPage.length - 1);
    } catch {
      // Saving succeeded even if session storage cannot hold an Edit action.
    }
  }

  // Read these before showing the new confirmation, so that a save running in parallel is never discarded.
  let shown = [];
  try {
    shown = (await tabEdits(browser, tab.id)).filter(([, entry]) => entry.shown).map(([key]) => key);
  } catch {
    // A later save or closing the tab removes them.
  }

  const key = editPrefix + details.editId;
  let documentId;
  let openEditors;
  try {
    const results = await browser.scripting.executeScript({ target: { tabId: tab.id }, func: showFeedback, args: [details] });
    documentId = results?.[0]?.documentId;
    openEditors = results?.[0]?.result;
  } catch {
    await Promise.allSettled([
      browser.storage.session.remove(key),
      browser.action.setBadgeText({ tabId: tab.id, text: '✓' }),
      browser.action.setTitle({ tabId: tab.id, title: 'PlainDo · ' + message }),
    ]);
    return;
  }

  if (Array.isArray(openEditors)) {
    // The new confirmation replaced the previous one. Keep only the edits that are still open.
    const unused = shown.filter((item) => !openEditors.includes(item.slice(editPrefix.length)));
    if (unused.length) await browser.storage.session.remove(unused).catch(() => {});
  }

  if (!details.editId) return;
  try {
    // Open the fallback only for the document that shows Edit, where the browser identifies documents.
    const entry = (await browser.storage.session.get(key))[key];
    if (entry) await browser.storage.session.set({ [key]: { ...entry, shown: true, documentId } });
  } catch {
    // The tab, top frame and random ID are still checked.
  }
}

export function registerCaptureEvents(browser, dependencies = { quickSave }) {
  browser.runtime.onInstalled.addListener(async () => {
    await browser.contextMenus.removeAll();
    for (const [id, title, context] of [
      [pageMenu, 'Save page to Inbox', 'page'],
      [selectionMenu, 'Save selection as note', 'selection'],
    ]) {
      browser.contextMenus.create({ id, title, contexts: [context], documentUrlPatterns: patterns }, () => {
        if (browser.runtime.lastError) console.error('PlainDo could not register its capture menu.');
      });
    }
  });

  async function handleCapture(info, tab) {
    const capture = makeCapture(info, tab, typeof browser.runtime.getBrowserInfo !== 'function');
    if (!capture) return;
    let result;
    try {
      result = await dependencies.quickSave(capture);
    } catch (error) {
      const problem = error instanceof Error ? error.message : 'Could not save this capture.';
      const needsInbox = capture.kind === 'selection' && ['partial', 'recovery'].includes(error?.code) && error.path;
      const retry = needsInbox ? {
        kind: 'note-link', title: capture.title, url: capture.url, path: error.path, collectionId: error.collectionId,
      } : capture;
      await openCapture(browser, { ...retry, error: problem, errorCode: error?.code }, tab);
      return;
    }
    await notify(browser, tab, result, capture);
  }

  const reportFailure = () => console.error('PlainDo could not open the capture window.');
  browser.contextMenus.onClicked.addListener((info, tab) => handleCapture(info, tab).catch(reportFailure));
  browser.action.onClicked.addListener(() => openPage(browser, 'capture.html').catch(reportFailure));

  browser.tabs.onRemoved.addListener(async (tabId) => {
    try {
      const keys = (await tabEdits(browser, tabId)).map(([key]) => key);
      if (keys.length) await browser.storage.session.remove(keys);
    } catch {
      // Session storage is cleared when the browser closes.
    }
  });

  const missingEdit = { ok: false, error: 'This edit is no longer available. Save the page again to add a note.' };

  async function findEdit(key, sender) {
    const entry = (await browser.storage.session.get(key))[key];
    return entry && sender.tab?.id === entry.tabId ? entry : undefined;
  }

  async function saveEdit(id, text, sender) {
    const key = editPrefix + id;
    const entry = await findEdit(key, sender);
    if (!entry) return missingEdit;
    const capture = { ...entry.capture, text };
    try {
      await dependencies.quickSave(capture);
    } catch (error) {
      const problem = error instanceof Error ? error.message : 'Could not save the note.';
      if (!recoverable.has(error?.code)
        || !await openCapture(browser, { ...capture, error: problem }, sender.tab)) return { ok: false, error: problem };
      await browser.storage.session.remove(key).catch(() => {});
      return { ok: false, recovering: true };
    }
    await browser.storage.session.remove(key).catch(() => {});
    return { ok: true };
  }

  // Moves an edit to a popup when the site does not let the inline editor load.
  async function openEdit(id, sender) {
    const key = editPrefix + id;
    const entry = await findEdit(key, sender);
    if (!entry || (entry.documentId && sender.documentId && entry.documentId !== sender.documentId)) return missingEdit;
    if (!await openCapture(browser, entry.capture, sender.tab)) {
      return { ok: false, error: 'Could not open the note editor. Try again.' };
    }
    await browser.storage.session.remove(key).catch(() => {});
    return { ok: true };
  }

  // Notes come only from the packaged editor in a frame. The confirmation can only ask for the popup.
  function editAction(message, sender) {
    if (sender.id !== browser.runtime.id || typeof message?.id !== 'string'
      || !/^[0-9a-f-]{36}$/u.test(message.id)) return undefined;
    const { type, id, text } = message;
    if (type === 'plain-do-save-edit' && sender.url === browser.runtime.getURL(editorPage) && sender.frameId > 0
      && typeof text === 'string' && text.length <= noteLimit) return () => saveEdit(id, text, sender);
    if (type === 'plain-do-open-edit' && sender.frameId === 0) return () => openEdit(id, sender);
    return undefined;
  }

  // IDs stay here while in use and after they are used. Only a failed attempt can be retried.
  const claimed = new Set();
  browser.runtime.onMessage.addListener((message, sender, reply) => {
    const action = editAction(message, sender);
    if (!action) return false;
    const { id, type } = message;
    if (claimed.has(id)) {
      reply({ ok: false, error: 'This note is already being saved.' });
      return false;
    }
    claimed.add(id);
    action()
      .catch(() => ({
        ok: false,
        error: type === 'plain-do-open-edit' ? 'Could not open the note editor. Try again.' : 'Could not save the note. Try again.',
      }))
      .then((result) => {
        if (!result.ok && !result.recovering) claimed.delete(id);
        reply(result);
      });
    return true;
  });
}

const extension = globalThis.browser ?? globalThis.chrome;
if (extension?.runtime?.id) registerCaptureEvents(extension);
