// This runs in the isolated world on the source tab, so it cannot use anything outside its own body.
// The site shares this DOM. The note field therefore lives in an extension page inside a frame.
// Returns the edit IDs of the editors open in this document.
export function showFeedback(details) {
  // Only the latest confirmation stays. Open editors are kept separately and are never replaced.
  globalThis.plainDoConfirmation?.();
  const editors = globalThis.plainDoEditors ??= new Map();
  for (const editor of editors.keys()) {
    if (!editor.isConnected) editors.delete(editor);
  }
  let previousFocus = document.activeElement;
  // Do not cover a note that is still being typed after an earlier save.
  const used = [...editors.values()].map((editor) => editor.position);
  const position = ['bottom:16px', 'top:16px'].find((value) => !used.includes(value)) ?? 'top:calc(50% - 32px)';
  const host = document.createElement('div');
  host.style.cssText = `all:initial;position:fixed;right:16px;${position};z-index:2147483647;max-width:calc(100vw - 32px)`;
  const shadow = host.attachShadow({ mode: 'closed' });
  let editing = false;
  let frameTimer;
  const toast = document.createElement('div');
  toast.style.cssText = 'display:flex;align-items:center;gap:12px;padding:12px 16px;border:1px solid #d5d9e0;border-radius:10px;outline:0;background:#fff;color:#20232b;box-shadow:0 6px 24px #0003;font:14px/1.45 system-ui,sans-serif';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  toast.append(status);
  const edit = document.createElement('button');
  const dismiss = document.createElement('button');
  if (details.editId) {
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.style.cssText = 'cursor:pointer;font:inherit;color:#245caa;border:0;border-radius:4px;background:#fff;padding:6px';
    edit.addEventListener('click', openEditor);
    dismiss.type = 'button';
    dismiss.textContent = '×';
    dismiss.setAttribute('aria-label', 'Close');
    dismiss.style.cssText = 'cursor:pointer;font:inherit;color:#4b5261;border:0;border-radius:4px;background:#fff;padding:6px;min-width:32px;margin-left:-8px';
    dismiss.addEventListener('click', () => close());
    toast.append(edit, dismiss);
  }

  function close(restoreFocus = true) {
    clearTimeout(frameTimer);
    window.removeEventListener('pagehide', leave);
    if (globalThis.plainDoConfirmation === replace) globalThis.plainDoConfirmation = undefined;
    editors.delete(host);
    host.remove();
    if (restoreFocus) previousFocus?.focus?.({ preventScroll: true });
  }

  function replace() {
    close(Boolean(shadow.activeElement));
  }

  // The browser can restore a page the user left. Its Edit may have been discarded by then.
  function leave() {
    if (!editors.has(host)) close(false);
  }

  function openEditor() {
    editing = true;
    // Stays an editor until it closes, even if opening fails and Edit is offered again.
    editors.set(host, { id: details.editId, position });
    if (globalThis.plainDoConfirmation === replace) globalThis.plainDoConfirmation = undefined;
    toast.setAttribute('role', 'dialog');
    toast.setAttribute('aria-label', 'Edit Inbox entry');
    // Keep focus here, so Escape works until the frame takes over.
    toast.tabIndex = -1;
    toast.focus({ preventScroll: true });
    edit.remove();
    dismiss.remove();
    status.textContent = 'Opening…';

    const frame = document.createElement('iframe');
    frame.title = 'Edit Inbox entry';
    frame.style.cssText = 'display:block;border:0;width:min(334px,calc(100vw - 58px));height:0;position:absolute;visibility:hidden';
    frame.addEventListener('load', () => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => {
        if (data?.type === 'close') {
          close();
          return;
        }
        if (Number.isFinite(data?.height)) frame.style.height = Math.min(Math.max(data.height, 80), 320) + 'px';
        if (data?.type !== 'ready') return;
        clearTimeout(frameTimer);
        status.textContent = '';
        status.style.display = 'none';
        toast.style.padding = '8px 12px';
        frame.style.position = 'static';
        frame.style.visibility = 'visible';
        frame.focus({ preventScroll: true });
        port1.postMessage({ type: 'focus' });
      };
      // The browser drops this message unless the frame really holds the extension page.
      frame.contentWindow.postMessage({ type: 'plain-do-edit', id: details.editId }, details.frameOrigin, [port2]);
    });
    frame.src = details.frameUrl;
    // A site policy can block the frame without a reliable error event.
    frameTimer = setTimeout(() => openFallback(frame), 2000);
    toast.append(frame);
  }

  async function openFallback(frame) {
    frame.remove();
    let problem;
    try {
      const response = await (globalThis.browser ?? globalThis.chrome).runtime.sendMessage({
        type: 'plain-do-open-edit', id: details.editId,
      });
      if (response?.ok) {
        close();
        return;
      }
      problem = response?.error;
    } catch {
      // The extension may have been reloaded.
    }
    editing = false;
    status.textContent = problem || 'Could not open the note editor. Try again.';
    toast.append(edit, dismiss);
    edit.focus({ preventScroll: true });
  }

  // Keep keys pressed on the confirmation away from the site's shortcuts and focus handlers.
  for (const type of ['keydown', 'keypress', 'keyup', 'focusin']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  // The confirmation can stay for a long time, so return focus to where the user was before entering it.
  host.addEventListener('focusin', (event) => {
    if (event.relatedTarget) previousFocus = event.relatedTarget;
  });
  // The frame handles Escape itself once it has focus.
  host.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !editing || event.isComposing) return;
    event.preventDefault();
    close();
  });
  shadow.append(toast);
  document.documentElement.append(host);
  status.textContent = details.message;
  globalThis.plainDoConfirmation = replace;
  window.addEventListener('pagehide', leave);
  // Only a confirmation without actions closes by itself.
  if (!details.editId) {
    let expired = false;
    const closeUnlessHovered = () => {
      expired = true;
      if (!host.matches(':hover')) close(false);
    };
    host.addEventListener('mouseleave', () => {
      if (expired) closeUnlessHovered();
    });
    setTimeout(closeUnlessHovered, 4500);
  }
  return [...editors.values()].map((editor) => editor.id);
}
