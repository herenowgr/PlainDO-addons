# GTD.txt for Notepad++

Highlight priorities, project and context tags, due dates and links in GTD.txt lists.

**You need:** Notepad++ on Windows with the [PythonScript 3](https://github.com/bruderstein/PythonScript/releases) plugin for the same architecture.

## Install

1. Download `GTD.txt-for-NotepadPlusPlus-….zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. In Notepad++, open **Plugins → Python Script → New Script**. The window shows your scripts folder. Close it without saving.
3. Copy `gtdtxt_syntax.py` into that folder.
4. Run **Plugins → Python Script → Scripts → gtdtxt_syntax**.

The script runs until you close Notepad++. To start it automatically, add these lines to `startup.py` in the same folder. Create the file if it does not exist.

```python
import gtdtxt_syntax
gtdtxt_syntax.install()
```

Then open **Plugins → Python Script → Configuration** and set **Initialisation** to **ATSTARTUP**.

Restart Notepad++ after replacing an installed version of the script.

## Which files are recognized

The nine standard list filenames and the optional `contexts.txt`, where lines with a single saved `@context` are colored. Save your lists as UTF-8.

In `horizons.txt`, the level tokens `h:2` through `h:5` follow the Notepad++ Light or Dark mode. If Notepad++ has too few free indicators for the four level colors, those tokens use the metadata color.

## Uninstall

Remove the two lines from `startup.py` if you added them, delete `gtdtxt_syntax.py` from the scripts folder and restart Notepad++. Your lists stay as they are.

## Test from source

Run `python -B -m unittest discover` in this directory to test token classification.

## License

[MIT](LICENSE).
