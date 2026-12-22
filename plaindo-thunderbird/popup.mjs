import { displayedMessage, sendCaptureRequest } from './capture.mjs';

const browser = globalThis.messenger ?? globalThis.browser;
const status = document.getElementById('status');
const button = document.getElementById('action');

async function save(message) {
  button.hidden = true;
  status.textContent = 'Saving to Inbox…';
  try {
    const result = await sendCaptureRequest(browser, 'saveThunderbird', message);
    status.textContent = result.status === 'duplicate' ? 'Already saved to Inbox today.' : 'Saved to Inbox.';
  } catch (error) {
    if (error.code === 'setup') {
      askForCollection();
      return;
    }
    status.textContent = error.message;
    button.textContent = 'Try again';
    button.onclick = () => void save(message);
    button.hidden = false;
  }
}

function askForCollection() {
  status.textContent = 'Choose the folder containing your GTD.txt Inbox.';
  button.textContent = 'Choose folder';
  button.onclick = async () => {
    try {
      await browser.tabs.create({ url: browser.runtime.getURL('setup.html') + '?choose=1' });
    } catch (error) {
      status.textContent = error.message;
    }
  };
  button.hidden = false;
}

displayedMessage(browser).then((message) => save(message), (error) => {
  status.textContent = error.message;
});
