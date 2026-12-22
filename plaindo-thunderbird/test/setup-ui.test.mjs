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
