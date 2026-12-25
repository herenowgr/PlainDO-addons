import { quickSave } from './storage.js';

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
    return await browser.windows.create({ url, type: 'popup', width: 470, height: 420, focused: true });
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

// This runs in the isolated world on the source tab, so it cannot use anything outside its own body.
// The site shares this DOM. The note field therefore lives in an extension page inside a frame.
// Returns the edit IDs of the editors open in this document.
function showFeedback(details) {
  // Only the latest confirmation stays. Open editors are kept separately and are never replaced.
  globalThis.plainDoConfirmation?.();
  const editors = globalThis.plainDoEditors ??= new Map();
  for (const editor of editors.keys()) {
    if (!editor.isConnected) editors.delete(editor);
  }
  let previousFocus = document.activeElement;
  // Do not cover a note that is still being typed after an earlier save.
  const used = [...editors.values()].map((editor) => editor.position);
  const position = ['bottom:16px', 'top:16px'].find((value) => !used.includes(value)) ?? 'top:calc(50% - 32px)';
  const host = document.createElement('div');
  host.style.cssText = `all:initial;position:fixed;right:16px;${position};z-index:2147483647;max-width:calc(100vw - 32px)`;
  const shadow = host.attachShadow({ mode: 'closed' });
  let editing = false;
  let frameTimer;
  const toast = document.createElement('div');
  toast.style.cssText = 'display:flex;align-items:center;gap:12px;padding:12px 16px;border:1px solid #d5d9e0;border-radius:10px;outline:0;background:#fff;color:#20232b;box-shadow:0 6px 24px #0003;font:14px/1.45 system-ui,sans-serif';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  toast.append(status);
  const edit = document.createElement('button');
  const dismiss = document.createElement('button');
  if (details.editId) {
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.style.cssText = 'cursor:pointer;font:inherit;color:#245caa;border:0;border-radius:4px;background:#fff;padding:6px';
    edit.addEventListener('click', openEditor);
    dismiss.type = 'button';
    dismiss.textContent = '×';
    dismiss.setAttribute('aria-label', 'Close');
    dismiss.style.cssText = 'cursor:pointer;font:inherit;color:#4b5261;border:0;border-radius:4px;background:#fff;padding:6px;min-width:32px;margin-left:-8px';
    dismiss.addEventListener('click', () => close());
    toast.append(edit, dismiss);
  }

  function close(restoreFocus = true) {
    clearTimeout(frameTimer);
    window.removeEventListener('pagehide', leave);
    if (globalThis.plainDoConfirmation === replace) globalThis.plainDoConfirmation = undefined;
    editors.delete(host);
    host.remove();
    if (restoreFocus) previousFocus?.focus?.({ preventScroll: true });
  }

  function replace() {
    close(Boolean(shadow.activeElement));
  }

  // The browser can restore a page the user left. Its Edit may have been discarded by then.
  function leave() {
    if (!editors.has(host)) close(false);
  }

  function openEditor() {
    editing = true;
    // Stays an editor until it closes, even if opening fails and Edit is offered again.
    editors.set(host, { id: details.editId, position });
    if (globalThis.plainDoConfirmation === replace) globalThis.plainDoConfirmation = undefined;
    toast.setAttribute('role', 'dialog');
    toast.setAttribute('aria-label', 'Edit Inbox entry');
    // Keep focus here, so Escape works until the frame takes over.
    toast.tabIndex = -1;
    toast.focus({ preventScroll: true });
    edit.remove();
    dismiss.remove();
    status.textContent = 'Opening…';

    const frame = document.createElement('iframe');
    frame.title = 'Edit Inbox entry';
    frame.style.cssText = 'display:block;border:0;width:min(334px,calc(100vw - 58px));height:0;position:absolute;visibility:hidden';
    frame.addEventListener('load', () => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => {
        if (data?.type === 'close') {
          close();
          return;
        }
        if (Number.isFinite(data?.height)) frame.style.height = Math.min(Math.max(data.height, 80), 320) + 'px';
        if (data?.type !== 'ready') return;
        clearTimeout(frameTimer);
        status.textContent = '';
        status.style.display = 'none';
        toast.style.padding = '8px 12px';
        frame.style.position = 'static';
        frame.style.visibility = 'visible';
        frame.focus({ preventScroll: true });
        port1.postMessage({ type: 'focus' });
      };
      // The browser drops this message unless the frame really holds the extension page.
      frame.contentWindow.postMessage({ type: 'plain-do-edit', id: details.editId }, details.frameOrigin, [port2]);
    });
    frame.src = details.frameUrl;
    // A site policy can block the frame without a reliable error event.
    frameTimer = setTimeout(() => openFallback(frame), 2000);
    toast.append(frame);
  }

  async function openFallback(frame) {
    frame.remove();
    let problem;
    try {
      const response = await (globalThis.browser ?? globalThis.chrome).runtime.sendMessage({
        type: 'plain-do-open-edit', id: details.editId,
      });
      if (response?.ok) {
        close();
        return;
      }
      problem = response?.error;
    } catch {
      // The extension may have been reloaded.
    }
    editing = false;
    status.textContent = problem || 'Could not open the note editor. Try again.';
    toast.append(edit, dismiss);
    edit.focus({ preventScroll: true });
  }

  // Keep keys pressed on the confirmation away from the site's shortcuts and focus handlers.
  for (const type of ['keydown', 'keypress', 'keyup', 'focusin']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  // The confirmation can stay for a long time, so return focus to where the user was before entering it.
  host.addEventListener('focusin', (event) => {
    if (event.relatedTarget) previousFocus = event.relatedTarget;
  });
  // The frame handles Escape itself once it has focus.
  host.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !editing || event.isComposing) return;
    event.preventDefault();
    close();
  });
  shadow.append(toast);
  document.documentElement.append(host);
  status.textContent = details.message;
  globalThis.plainDoConfirmation = replace;
  window.addEventListener('pagehide', leave);
  // Only a confirmation without actions closes by itself.
  if (!details.editId) {
    let expired = false;
    const closeUnlessHovered = () => {
      expired = true;
      if (!host.matches(':hover')) close(false);
    };
    host.addEventListener('mouseleave', () => {
      if (expired) closeUnlessHovered();
    });
    setTimeout(closeUnlessHovered, 4500);
  }
  return [...editors.values()].map((editor) => editor.id);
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
        capture: { kind: 'edit', title: capture.title, url: capture.url, record: result.record },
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
      const needsInbox = capture.kind === 'selection' && error?.code === 'partial' && error.path;
      const retry = needsInbox ? { kind: 'note-link', title: capture.title, url: capture.url, path: error.path } : capture;
      await openCapture(browser, { ...retry, error: problem }, tab);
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
