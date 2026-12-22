# GTD.txt for Notepad++

**See what matters in your list at a glance.** Priorities, projects, contexts, due dates and links each get their own color. The files stay plain text, and the add-on never changes them.

**You need:** Notepad++ on Windows with the [PythonScript 3](https://github.com/bruderstein/PythonScript/releases) plugin for the same architecture. Tested with Notepad++ 8.9.9.1 and PythonScript 3.0.27.

## Install

1. Download `GTD.txt-for-NotepadPlusPlus-….zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. In Notepad++, open **Plugins → Python Script → New Script**. The window shows your scripts folder. Close it without saving.
3. Copy `gtdtxt_syntax.py` into that folder.
4. Run **Plugins → Python Script → Scripts → gtdtxt_syntax**.

To start it with Notepad++ every time, add these lines to `startup.py` in the same folder. Create the file if it does not exist.

```python
import gtdtxt_syntax
gtdtxt_syntax.install()
```

Then open **Plugins → Python Script → Configuration** and set **Initialisation** to **ATSTARTUP**.

## Which files are recognized

The nine standard list filenames and the optional `contexts.txt`, where lines with a single saved `@context` are colored. Save your lists as UTF-8.

## Technical details

- **How it colors:** the script sets foreground indicators through PythonScript, instead of a user-defined language, so it can follow the exact list names in both editor panes.
- **Themes:** it uses the PlainDo light or dark colors to match Notepad++.
- **One session:** the script runs until you close Notepad++, unless you add it to `startup.py`.

## Uninstall

Remove the two lines from `startup.py` if you added them, delete `gtdtxt_syntax.py` from the scripts folder and restart Notepad++. Your lists stay as they are.

## Test from source

Run `python -B -m unittest discover` in this directory to test token classification.

## License

[MIT](LICENSE).
