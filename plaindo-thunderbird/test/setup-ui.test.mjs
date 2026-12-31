import assert from 'node:assert/strict';
import test from 'node:test';

function stubUi(t, messenger, search = '') {
  const status = {};
  const button = {
    addEventListener(event, listener) {
      assert.equal(event, 'click');
      this.click = listener;
    },
  };
  const previous = Object.fromEntries(['document', 'location', 'messenger'].map((key) => [key, globalThis[key]]));
  Object.assign(globalThis, {
    document: { getElementById: (id) => ({ status, action: button }[id]) },
    location: { search },
    messenger,
  });
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  return { status, button };
}

test('popup opens the stable setup tab without launching the native folder picker itself', async (t) => {
  const tabs = [];
  const operations = [];
  const { status, button } = stubUi(t, {
    tabs: { query: async () => [{ id: 1 }], create: async (properties) => tabs.push(properties) },
    messageDisplay: { getDisplayedMessages: async () => ({ id: null, messages: [{ subject: 'Subject', headerMessageId: 'message@example.com' }] }) },
    runtime: {
      getURL: (file) => `moz-extension://example/${file}`,
      sendNativeMessage: async (host, data) => {
        operations.push(data.op);
        return { ok: false, code: 'setup', error: 'Choose folder.' };
      },
    },
  });
  await import('../popup.mjs?test=setup');
  await new Promise(setImmediate);
  assert.equal(button.textContent, 'Choose folder');
  assert.match(status.textContent, /Choose the folder/);
  await button.onclick();
  assert.deepEqual(tabs, [{ url: 'moz-extension://example/setup.html?choose=1' }]);
  assert.deepEqual(operations, ['saveThunderbird']);
});

test('stable setup tab connects the folder and instructs the user to click the message toolbar again', async (t) => {
  let choice = null;
  const operations = [];
  const { status, button } = stubUi(t, {
    runtime: { sendNativeMessage: async (host, data) => {
      operations.push(data.op);
      return { ok: true, result: choice };
    } },
  }, '?choose=1');
  await import('../setup.mjs?test=setup');
  await new Promise(setImmediate);
  assert.equal(button.disabled, false);
  assert.match(status.textContent, /Choose the folder/);
  choice = { name: 'Test collection' };
  await button.click();
  assert.equal(button.disabled, false);
  assert.match(status.textContent, /Folder connected\. Return to the message and select Save to PlainDo Inbox/);
  assert.deepEqual(operations, ['connectCollection', 'connectCollection']);
});

test('right-click capture retries the failed message and preserves prior successful saves', async (t) => {
  const captures = ['first', 'second', 'third'].map((subject) => ({ subject, messageId: `${subject}@example.test` }));
  const attempted = [];
  let blocked = true;
  const { status, button } = stubUi(t, { runtime: {
    sendMessage: async (message) => {
      assert.deepEqual(message, { captureId: 'context-capture' });
      return { captures };
    },
    sendNativeMessage: async (host, { op, capture }) => {
      assert.equal(op, 'saveThunderbird');
      attempted.push(capture.subject);
      if (capture.subject === 'second' && blocked) return { ok: false, code: 'permission', error: 'Could not write to the collection.' };
      return { ok: true, result: { status: capture.subject === 'third' ? 'duplicate' : 'saved' } };
    },
  } }, '?selection=context-capture');
  await import('../popup.mjs?test=context-retry');
  await new Promise(setImmediate);
  assert.deepEqual(attempted, ['first', 'second']);
  assert.equal(button.textContent, 'Try again');
  assert.match(status.textContent, /^Saved 1 message to Inbox\./);
  blocked = false;
  await button.onclick();
  assert.deepEqual(attempted, ['first', 'second', 'second', 'third']);
  assert.equal(status.textContent, 'Saved 2 messages to Inbox. 1 already in Inbox.');
});

test('missing and refused IDs never block the other messages or invite a retry', async (t) => {
  const { selectedMessages } = await import('../capture.mjs');
  const captures = await selectedMessages({}, { messages: ['first@example.test', '', 'org/repo%2F42', 'last@example.test']
    .map(headerMessageId => ({ headerMessageId })) });
  const attempted = [];
  const error = 'The message has no supported Message-ID.';
  let blocked = true;
  const { status, button } = stubUi(t, { runtime: {
    sendMessage: async () => ({ captures }),
    sendNativeMessage: async (host, { capture }) => {
      attempted.push(capture.messageId);
      if (capture.messageId.startsWith('org/')) return { ok: false, code: 'input', error };
      if (capture.messageId.startsWith('last') && blocked) return { ok: false, code: 'permission', error: 'Write failed.' };
      return { ok: true, result: { status: 'saved' } };
    },
  } }, '?selection=context-capture');
  await import('../popup.mjs?test=unsupported-id');
  await new Promise(setImmediate);
  assert.deepEqual(attempted, ['first@example.test', 'org/repo%2F42', 'last@example.test']);
  assert.match(status.textContent, /Write failed/);
  assert.equal(button.textContent, 'Try again');
  blocked = false;
  await button.onclick();
  assert.deepEqual(attempted, ['first@example.test', 'org/repo%2F42', 'last@example.test', 'last@example.test']);
  assert.match(status.textContent, /^Saved 2 messages to Inbox\. Skipped 2/);
  assert.equal(button.hidden, true);
});

for (const [duplicates, summary] of [
  [0, 'Saved 3 messages to Inbox.'],
  [3, '3 already in Inbox.'],
  [1, 'Saved 2 messages to Inbox. 1 already in Inbox.'],
]) {
  test(`mixed selection reports ${duplicates} duplicates separately from new and skipped messages`, async (t) => {
    const captures = ['first', '', 'second', 'third'].map(messageId => ({ messageId, subject: 'Demo' }));
    let attempts = 0;
    const { status, button } = stubUi(t, { runtime: {
      sendMessage: async () => ({ captures }),
      sendNativeMessage: async () => ({ ok: true, result: { status: attempts++ < duplicates ? 'duplicate' : 'saved' } }),
    } }, '?selection=test');
    await import(`../popup.mjs?test=skipped-${duplicates}`);
    await new Promise(setImmediate);
    assert.equal(status.textContent, `${summary} Skipped 1 without a supported Message-ID. Add it by hand.`);
    assert.equal(attempts, 3);
    assert.equal(button.hidden, true);
  });
}

test('right-click capture opens the existing native folder picker and resumes its own selection', async (t) => {
  const operations = [];
  let connected = false;
  const { status, button } = stubUi(t, { runtime: {
    sendMessage: async () => ({ captures: [{ subject: 'Subject', messageId: 'subject@example.test' }] }),
    sendNativeMessage: async (host, { op }) => {
      operations.push(op);
      if (op === 'connectCollection') {
        connected = true;
        return { ok: true, result: { name: 'Test collection' } };
      }
      return connected ? { ok: true, result: { status: 'saved' } } : { ok: false, code: 'setup', error: 'Choose folder.' };
    },
  } }, '?selection=context-capture');
  await import('../popup.mjs?test=context-setup');
  await new Promise(setImmediate);
  assert.equal(button.textContent, 'Choose folder');
  await button.onclick();
  assert.deepEqual(operations, ['saveThunderbird', 'connectCollection', 'saveThunderbird']);
  assert.equal(status.textContent, 'Saved to Inbox.');
});
