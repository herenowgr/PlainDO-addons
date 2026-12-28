import { displayedMessage, sendCaptureRequest } from './capture.mjs';

const browser = globalThis.messenger ?? globalThis.browser;
const status = document.getElementById('status');
const button = document.getElementById('action');
const captureId = new URLSearchParams(location.search).get('selection');
let captures;
let completed = 0;
let saved = 0;

async function save() {
  button.hidden = true;
  status.textContent = 'Saving to Inbox…';
  try {
    while (completed < captures.length) {
      const result = await sendCaptureRequest(browser, 'saveThunderbird', captures[completed]);
      completed++;
      if (result.status !== 'duplicate') saved++;
    }
    if (captures.length === 1) {
      status.textContent = saved ? 'Saved to Inbox.' : 'Already saved to Inbox today.';
    } else {
      const duplicates = completed - saved;
      const summary = saved ? `Saved ${saved} ${saved === 1 ? 'message' : 'messages'} to Inbox.` : '';
      status.textContent = [summary, duplicates ? `${duplicates} already in Inbox.` : ''].filter(Boolean).join(' ');
    }
  } catch (error) {
    if (error.code === 'setup') {
      askForCollection();
      return;
    }
    status.textContent = progress(error.message);
    button.textContent = 'Try again';
    button.onclick = save;
    button.hidden = false;
  }
}

function progress(message) {
  return completed ? `${completed} of ${captures.length} messages already in Inbox. ${message}` : message;
}

function askForCollection() {
  const prompt = 'Choose the folder containing your GTD.txt Inbox.';
  status.textContent = progress(prompt);
  button.textContent = 'Choose folder';
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (captureId) {
        status.textContent = 'Waiting for collection…';
        if (await sendCaptureRequest(browser, 'connectCollection')) await save();
        else status.textContent = progress(prompt);
      } else {
        await browser.tabs.create({ url: browser.runtime.getURL('setup.html') + '?choose=1' });
      }
    } catch (error) {
      status.textContent = progress(error.message);
    } finally {
      button.disabled = false;
    }
  };
  button.hidden = false;
}

async function initialize() {
  try {
    if (captureId) {
      const draft = await browser.runtime.sendMessage({ captureId });
      if (draft?.error) throw new Error(draft.error);
      if (!draft?.captures?.length) throw new Error('This capture expired. Right-click the message again.');
      captures = draft.captures;
    } else {
      captures = [await displayedMessage(browser)];
    }
    await save();
  } catch (error) {
    status.textContent = error.message;
  }
}

void initialize();
