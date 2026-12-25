"""GTD.txt foreground indicators for Notepad++ with PythonScript 3."""
import ntpath
import re


CONTEXTS_FILE = "contexts.txt"
FILES = frozenset({
    "inbox.txt", "todo.txt", "projects.txt", "waitingfor.txt", "somedaymaybe.txt",
    "ticklers.txt", "reference.txt", "horizons.txt", "done.txt", CONTEXTS_FILE,
})
PALETTE = {
    "priority": ((133, 83, 0), (255, 193, 93)),
    "project": ((104, 64, 160), (196, 160, 255)),
    "context": ((23, 102, 90), (131, 225, 210)),
    "due": ((175, 41, 65), (255, 135, 149)),
    "link": ((36, 92, 170), (169, 197, 255)),
    "metadata": ((85, 93, 109), (178, 178, 188)),
    "planning": ((49, 93, 22), (180, 220, 117)),
}
HORIZON_PALETTE = {
    "h:2": ((41, 63, 83), (197, 213, 228)),
    "h:3": ((54, 81, 105), (176, 198, 221)),
    "h:4": ((66, 95, 123), (151, 182, 211)),
    "h:5": ((77, 108, 137), (129, 165, 201)),
}
LINK_FIELDS = frozenset({"url", "file", "path", "id", "parent", "after", "area"})
PLANNING_FIELDS = frozenset({"est", "rec", "t"})
# The same whitespace as JavaScript's \S, including NBSP and BOM.
TOKEN = re.compile(r"[^\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")
PRIORITY = re.compile(r"\([A-Z]\)")
DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
KEY = re.compile(r"[A-Za-z][A-Za-z0-9_-]*")
CONTEXT_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
ENERGY_CONTEXTS = frozenset({"lowenergy", "mediumenergy", "highenergy"})


def _role(token, filename):
    if len(token) > 1 and token[0] == "+" and not re.fullmatch(r"\+[0-9]+", token):
        return "project"
    if len(token) > 1 and token[0] == "@":
        return "planning" if token[1:] in ENERGY_CONTEXTS else "context"
    if token.lower().startswith(("http://", "https://")):
        return None
    key, colon, value = token.partition(":")
    if not colon or (not value and key != "after") or not KEY.fullmatch(key):
        return None
    if key == "h":
        if filename != "horizons.txt":
            return None
        return token if token in HORIZON_PALETTE else "metadata"
    if key == "due":
        return "due"
    if key in PLANNING_FIELDS:
        return "planning"
    return "link" if key in LINK_FIELDS else "metadata"


def syntax_ranges(line, filename):
    """Yield (start, end, role) in Python character offsets on a single line."""
    matches = list(TOKEN.finditer(line))
    if filename == CONTEXTS_FILE:
        if len(matches) == 1:
            match = matches[0]
            value = match[0]
            name = value[1:]
            if (value.startswith("@") and name and name not in ENERGY_CONTEXTS
                    and not CONTEXT_CONTROL.search(name)):
                yield match.start(), match.end(), "context"
        return

    closed = line.startswith("x ")
    priority_at = int(closed)
    has_priority = priority_at < len(matches) and PRIORITY.fullmatch(matches[priority_at][0])
    body_at = priority_at + bool(has_priority)
    for _ in range(2 if closed else 1):
        if body_at == len(matches) or not DATE.fullmatch(matches[body_at][0]):
            break
        body_at += 1
    for index, match in enumerate(matches):
        if has_priority and index == priority_at:
            role = "priority"
        elif index < body_at:
            role = "metadata"
        else:
            role = _role(match[0], filename)
        if role:
            yield match.start(), match.end(), role


class _Highlighter:
    def __init__(self, npp):
        self.npp = npp
        first = npp.notepad.allocateIndicator(len(PALETTE))
        if not first:
            raise RuntimeError("Notepad++ could not allocate indicators for GTD.txt.")
        self.ids = dict(zip(PALETTE, range(first, first + len(PALETTE))))
        first_horizon = npp.notepad.allocateIndicator(len(HORIZON_PALETTE))
        if first_horizon:
            self.ids.update(zip(HORIZON_PALETTE, range(first_horizon, first_horizon + len(HORIZON_PALETTE))))
        self.colors = {**PALETTE, **HORIZON_PALETTE}
        self.panes = (npp.editor1, npp.editor2)
        self.highlighted = set()

    def start(self):
        npp = self.npp
        notifications = [npp.NOTIFICATION.BUFFERACTIVATED, npp.NOTIFICATION.FILESAVED]
        dark_change = getattr(npp.NOTIFICATION, "DARKMODECHANGED", None)
        if dark_change is not None:
            notifications.append(dark_change)
        npp.notepad.callback(self.refresh, notifications)
        npp.notepad.callback(self.close, [npp.NOTIFICATION.FILECLOSED])
        for view, pane in enumerate(self.panes):
            pane.callbackSync(
                lambda event, view=view: self.modified(view, event),
                [npp.SCINTILLANOTIFICATION.MODIFIED],
            )
        self.refresh({})

    def close(self, event):
        self.highlighted.discard(event["bufferID"])

    def modified(self, view, event):
        # Ignore indicator changes triggered by the painter itself.
        change = event["modificationType"] & 3  # SC_MOD_INSERTTEXT | SC_MOD_DELETETEXT
        if not change:
            return
        for pane, buffer_id, filename in self.current_buffers():
            if pane is not self.panes[view] or filename not in FILES:
                continue
            start = event["position"]
            end = start + (event["length"] if change & 1 else 0)
            self.paint(pane, buffer_id, filename,
                       first_line=pane.lineFromPosition(start), last_line=pane.lineFromPosition(end))

    def current_buffers(self):
        notepad = self.npp.notepad
        current = [notepad.getCurrentDocIndex(view) for view in range(len(self.panes))]
        for path, buffer_id, index, view in notepad.getFiles():
            if index == current[view]:
                yield self.panes[view], buffer_id, ntpath.basename(path)

    def refresh(self, _event):
        for pane, buffer_id, filename in self.current_buffers():
            if filename in FILES or buffer_id in self.highlighted:
                self.paint(pane, buffer_id, filename)

    def paint(self, pane, buffer_id, filename, first_line=0, last_line=None):
        original_indicator = pane.getIndicatorCurrent()
        try:
            line_count = pane.getLineCount()
            whole_buffer = last_line is None
            if whole_buffer:
                last_line = line_count - 1
            start_byte = pane.positionFromLine(first_line)
            end_byte = (pane.positionFromLine(last_line + 1)
                        if last_line + 1 < line_count else pane.getTextLength())
            if whole_buffer:
                dark = int(self.npp.notepad.isDarkModeEnabled())
            for role, indicator in self.ids.items():
                if whole_buffer:
                    pane.indicSetStyle(indicator, self.npp.INDICATORSTYLE.TEXTFORE)
                    pane.indicSetFore(indicator, self.colors[role][dark])
                pane.setIndicatorCurrent(indicator)
                pane.indicatorClearRange(start_byte, end_byte - start_byte)
            if filename not in FILES:
                self.highlighted.discard(buffer_id)
                return
            for line_number in range(first_line, last_line + 1):
                start = pane.positionFromLine(line_number)
                line = pane.getLine(line_number)
                for first, last, role in syntax_ranges(line, filename):
                    begin = pane.positionRelative(start, first)
                    end = pane.positionRelative(start, last)
                    pane.setIndicatorCurrent(self.ids.get(role, self.ids["metadata"]))
                    pane.indicatorFillRange(begin, end - begin)
            self.highlighted.add(buffer_id)
        finally:
            pane.setIndicatorCurrent(original_indicator)


def install():
    import Npp

    # Keep one controller when the script is run again from the menu.
    highlighter = getattr(Npp, "_gtdtxt_highlighter", None)
    if highlighter is None:
        highlighter = _Highlighter(Npp)
        highlighter.start()
        Npp._gtdtxt_highlighter = highlighter
    else:
        highlighter.refresh({})


if __name__ == "__main__":
    install()
