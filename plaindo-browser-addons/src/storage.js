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
    error.collectionId = response?.collectionId;
    throw error;
  }
  return response.result;
}

export const getCollection = () => firefox ? native('getCollection') : chromeFiles.getCollection();
export const connectCollection = () => firefox ? native('connectCollection') : chromeFiles.connectCollection();
export const chooseNoteFolder = () => firefox ? native('chooseNoteFolder') : chromeFiles.chooseNoteFolder();
export async function quickSave(capture, options) {
  if (!firefox) return chromeFiles.quickSave(capture, { ...options, boundEdit: true });
  if (capture.kind === 'page') return native('quickSave', { ...capture, bindCollection: true });
  const link = capture.kind === 'note-link';
  if (!link && capture.kind !== 'edit') return native('quickSave', capture);
  if (link && !capture.collectionId) {
    throw Object.assign(new Error('Update the PlainDo helper and save the selection again.'), { code: 'conflict' });
  }
  try {
    // Older helpers reject bound operations before they can write to another collection.
    return await native('quickSave', { ...capture, kind: link ? 'bound-note-link' : 'bound-edit' });
  } catch (error) {
    if (error.code === 'input' && error.message === 'Unknown capture type.') {
      if (link) throw Object.assign(new Error('Update the PlainDo helper and try again.'), { code: 'helper' });
      throw Object.assign(new Error('The original Inbox entry changed. Reopen it in PlainDo to edit.'), { code: 'conflict' });
    }
    throw error;
  }
}
