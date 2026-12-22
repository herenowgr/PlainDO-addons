import * as chromeFiles from './inbox.js';

const host = 'eu.plaindo.quick_capture';
const firefox = typeof globalThis.browser?.runtime?.getBrowserInfo === 'function';

async function native(op, capture) {
  let response;
  try {
    response = await globalThis.browser.runtime.sendNativeMessage(host, { op, capture });
  } catch (cause) {
    const error = new Error('Install the PlainDo helper, then try again.', { cause });
    error.code = 'helper';
    throw error;
  }
  if (!response?.ok) {
    const error = new Error(response?.error ?? 'The PlainDo helper did not complete the request.');
    error.code = response?.code;
    error.path = response?.path;
    throw error;
  }
  return response.result;
}

export const getCollection = () => firefox ? native('getCollection') : chromeFiles.getCollection();
export const connectCollection = () => firefox ? native('connectCollection') : chromeFiles.connectCollection();
export const chooseNoteFolder = () => firefox ? native('chooseNoteFolder') : chromeFiles.chooseNoteFolder();
export const quickSave = (capture, options) => firefox ? native('quickSave', capture) : chromeFiles.quickSave(capture, options);
