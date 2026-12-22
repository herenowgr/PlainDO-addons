const host = 'eu.plaindo.thunderbird_capture';

export async function displayedMessage(browser) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('Open one Thunderbird message first.');
  let page = await browser.messageDisplay.getDisplayedMessages(tab.id);
  const messages = [...page.messages];
  while (page.id && messages.length < 2) {
    page = await browser.messages.continueList(page.id);
    messages.push(...page.messages);
  }
  if (page.id) await browser.messages.abortList(page.id).catch(() => {});

  const [message] = messages;
  if (messages.length !== 1 || message.external || !message.headerMessageId) {
    throw new Error('Open one message from your Thunderbird mailbox.');
  }
  return { subject: message.subject ?? '', messageId: message.headerMessageId };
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
