import { displayedMessage, selectedMessages } from './capture.mjs';

const browser = globalThis.messenger ?? globalThis.browser;
const listMenu = 'plaindo-save-message-selection';
const bodyMenu = 'plaindo-save-open-message';
const title = 'Save to PlainDo Inbox';
const pending = new Map();
let menuGeneration = 0;

browser.runtime.onInstalled.addListener(() => {
  browser.menus.create({ id: listMenu, title, contexts: ['message_list'] });
  browser.menus.create({ id: bodyMenu, title, contexts: ['page', 'frame'], visible: false });
});

browser.menus.onShown.addListener(async ({ contexts }, tab) => {
  const generation = ++menuGeneration;
  if (tab?.id === undefined || contexts.includes('message_list') ||
      !contexts.some((context) => context === 'page' || context === 'frame')) return;
  // Thunderbird does not have a dedicated context for the body of an open message.
  const message = await displayedMessage(browser, tab.id).catch(() => null);
  if (!message || generation !== menuGeneration) return;
  await browser.menus.update(bodyMenu, { visible: true });
  if (generation === menuGeneration) await browser.menus.refresh();
});

browser.menus.onHidden.addListener(() => {
  menuGeneration++;
  return browser.menus.update(bodyMenu, { visible: false });
});

browser.runtime.onMessage.addListener((message, sender) => {
  const draft = pending.get(message?.captureId);
  if (!draft || sender.url !== draft.url) return undefined;
  pending.delete(message.captureId);
  clearTimeout(draft.timeout);
  return Promise.resolve(draft.payload);
});

browser.menus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== listMenu && info.menuItemId !== bodyMenu) return;
  let payload;
  try {
    if (info.menuItemId === bodyMenu && tab?.id === undefined) throw new Error('Open one Thunderbird message first.');
    const captures = info.menuItemId === listMenu ? await selectedMessages(browser, info.selectedMessages)
      : [await displayedMessage(browser, tab.id)];
    payload = { captures };
  } catch (error) {
    payload = { error: error.message };
  }

  const id = crypto.randomUUID();
  const url = browser.runtime.getURL(`capture.html?selection=${id}`);
  const timeout = setTimeout(() => pending.delete(id), 60_000);
  pending.set(id, { url, payload, timeout });
  try {
    await browser.windows.create({ type: 'popup', url, width: 390, height: 190 });
  } catch {
    try {
      await browser.tabs.create({ url });
    } catch (error) {
      pending.delete(id);
      clearTimeout(timeout);
      throw error;
    }
  }
});
