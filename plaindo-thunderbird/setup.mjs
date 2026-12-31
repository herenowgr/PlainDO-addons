import { sendCaptureRequest } from './capture.mjs';

const browser = globalThis.messenger ?? globalThis.browser;
const status = document.getElementById('status');
const button = document.getElementById('action');

async function chooseFolder() {
  button.disabled = true;
  status.textContent = 'Waiting for collection…';
  try {
    const collection = await sendCaptureRequest(browser, 'connectCollection');
    status.textContent = collection
      ? 'Folder connected. Return to the message and select Save to PlainDo Inbox.'
      : 'Choose the folder containing your GTD.txt Inbox.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

button.addEventListener('click', chooseFolder);
if (new URLSearchParams(location.search).has('choose')) void chooseFolder();
