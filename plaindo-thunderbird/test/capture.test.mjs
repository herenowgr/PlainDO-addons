import assert from 'node:assert/strict';
import test from 'node:test';
import { displayedMessage, selectedMessages, sendCaptureRequest } from '../capture.mjs';

const message = { id: 21, headerMessageId: 'message@example.net', subject: 'An example' };

function client(firstPage) {
  return {
    tabs: { query: async (filter) => {
      assert.deepEqual(filter, { active: true, currentWindow: true });
      return [{ id: 42 }];
    } },
    messageDisplay: { getDisplayedMessages: async (tabId) => {
      assert.equal(tabId, 42);
      return firstPage;
    } },
  };
}

test('captures only the displayed subject and durable header Message-ID', async () => {
  const browser = client({ id: null, messages: [message] });
  let request;
  browser.runtime = { sendNativeMessage: async (host, data) => {
    request = { host, data };
    return { ok: true, result: { status: 'saved' } };
  } };
  const capture = await displayedMessage(browser);
  assert.deepEqual(capture, { subject: message.subject, messageId: message.headerMessageId });
  assert.deepEqual(await sendCaptureRequest(browser, 'saveThunderbird', capture), { status: 'saved' });
  assert.deepEqual(request, { host: 'eu.plaindo.thunderbird_capture', data: { op: 'saveThunderbird', capture } });
});

test('finishes pagination before treating a displayed message as the only one', async () => {
  const first = { id: 'list-1', messages: [message] };
  const browser = client(first);
  const aborted = [];
  browser.messages = {
    continueList: async (id) => {
      assert.equal(id, 'list-1');
      return { id: 'list-1', messages: [{ ...message, id: 22, headerMessageId: 'other@example.net' }] };
    },
    abortList: async (id) => { aborted.push(id); },
  };
  await assert.rejects(displayedMessage(browser), /Open one message/);
  assert.deepEqual(aborted, ['list-1']);
  browser.messages.continueList = async () => ({ id: null, messages: [] });
  assert.equal((await displayedMessage(browser)).messageId, message.headerMessageId);
});

test('rejects no active tab, empty or multiple displays, external files and missing IDs', async () => {
  await assert.rejects(displayedMessage({ tabs: { query: async () => [] } }), /Open one Thunderbird message/);
  for (const messages of [[], [message, message], [{ ...message, external: true }], [{ ...message, headerMessageId: '' }]]) {
    await assert.rejects(displayedMessage(client({ id: null, messages })), /Open one message/);
  }
});

test('menu captures use the clicked selection across all pages and keep only subject and Message-ID', async () => {
  const second = { ...message, id: 22, subject: 'Another', headerMessageId: 'other@example.net', author: 'sender@example.net' };
  const browser = { messages: {
    continueList: async (id) => {
      assert.equal(id, 'current-selection');
      return { id: null, messages: [second] };
    },
  } };
  assert.deepEqual(await selectedMessages(browser, { id: 'current-selection', messages: [message] }), [
    { subject: message.subject, messageId: message.headerMessageId },
    { subject: second.subject, messageId: second.headerMessageId },
  ]);
  await assert.rejects(selectedMessages(browser, { id: null, messages: [message, { ...second, external: true }] }), /Message-ID/);
});

test('an open-message context uses its event tab even if a different tab is active', async () => {
  const browser = client({ id: null, messages: [message] });
  browser.tabs.query = () => assert.fail('an explicit tab must not fall back to the active tab');
  assert.deepEqual(await displayedMessage(browser, 42), { subject: message.subject, messageId: message.headerMessageId });
});

test('preserves a native setup result and reports unavailable helper', async () => {
  const browser = { runtime: { sendNativeMessage: async () => ({ ok: false, code: 'setup', error: 'Choose your collection.' }) } };
  await assert.rejects(sendCaptureRequest(browser, 'saveThunderbird', {}), { code: 'setup', message: 'Choose your collection.' });
  browser.runtime.sendNativeMessage = async () => { throw new Error('No such native application'); };
  await assert.rejects(sendCaptureRequest(browser, 'saveThunderbird', {}), /Install the PlainDo helper/);
});
