// The note stays in this extension page. The site that contains it can read neither its keys nor its text.
const form = document.querySelector('#edit');
const note = document.querySelector('#note');
const cancel = document.querySelector('#cancel');
const save = document.querySelector('#save');
const status = document.querySelector('#status');

let editId;
let port;
let saving = false;

// Report only through the private port. Posting to the parent window would give the site a handle to this frame.
function report(type) {
  port?.postMessage({ type, height: Math.ceil(document.body.getBoundingClientRect().height) });
}

function message(value, error = false) {
  status.textContent = value;
  status.dataset.error = String(error);
  report('resize');
}

function setSaving(value) {
  saving = value;
  note.readOnly = value;
  save.disabled = value;
  cancel.disabled = value;
}

// A site can embed this page itself, but it has no valid ID, so the background rejects its saves.
globalThis.addEventListener('message', (event) => {
  if (port || event.source !== globalThis.parent || event.data?.type !== 'plain-do-edit'
    || typeof event.data.id !== 'string' || !event.ports[0]) return;
  editId = event.data.id;
  [port] = event.ports;
  port.onmessage = ({ data }) => {
    if (data?.type === 'focus') note.focus();
  };
  report('ready');
});

cancel.addEventListener('click', () => {
  if (!saving) report('close');
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || saving || event.isComposing) return;
  event.preventDefault();
  report('close');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saving || !port) return;
  setSaving(true);
  message('Saving…');
  let problem;
  try {
    const response = await (globalThis.browser ?? globalThis.chrome).runtime.sendMessage({
      type: 'plain-do-save-edit', id: editId, text: note.value,
    });
    // A recovery window now holds the note if access has to be restored.
    if (response?.ok || response?.recovering) {
      report('close');
      return;
    }
    problem = response?.error;
  } catch {
    // The extension may have been reloaded. Keep the note visible.
  }
  message(problem || 'Could not save the note. Try again.', true);
  setSaving(false);
  note.focus();
});
