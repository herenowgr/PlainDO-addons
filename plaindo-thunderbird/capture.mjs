const host = 'eu.plaindo.thunderbird_capture';

async function messageList(browser, page, limit = Infinity) {
  const messages = [];
  try {
    for (;;) {
      messages.push(...page.messages);
      if (!page.id || messages.length >= limit) return messages;
      page = await browser.messages.continueList(page.id);
    }
  } finally {
    if (page.id) await browser.messages.abortList(page.id).catch(() => {});
  }
}

function captureMessage(message) {
  if (message.external) return null;
  return { subject: message.subject ?? '', messageId: message.headerMessageId ?? '' };
}

export async function displayedMessage(browser, tabId) {
  if (tabId === undefined) {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
  }
  if (tabId === undefined) throw new Error('Open one Thunderbird message first.');
  const [message, other] = await messageList(browser, await browser.messageDisplay.getDisplayedMessages(tabId), 2);
  const capture = message && !other && captureMessage(message);
  if (!capture?.messageId) throw new Error('Open one message from your Thunderbird mailbox with a Message-ID.');
  return capture;
}

export async function selectedMessages(browser, page) {
  const captures = page ? (await messageList(browser, page)).map(captureMessage) : [];
  if (!captures.length || captures.some((capture) => !capture)) {
    throw new Error('Select messages from your Thunderbird mailbox with a Message-ID.');
  }
  return captures;
}

export async function sendCaptureRequest(browser, op, capture) {
  let response;
  try {
    response = await browser.runtime.sendNativeMessage(host, { op, ...(capture && { capture }) });
  } catch (cause) {
    throw new Error('Install the PlainDo helper, then try again.', { cause });
  }
  if (!response?.ok) {
    throw Object.assign(new Error(response?.error ?? 'Could not save to Inbox.'), { code: response?.code });
  }
  return response.result;
}
