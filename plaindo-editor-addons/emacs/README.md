# GTD.txt for Emacs

**See what matters in your list at a glance.** Priorities, projects, contexts, due dates and links each get their own color. The files stay plain text, and the add-on never changes them.

**You need:** Emacs on Windows, macOS or Linux.

## Install

1. Download `GTD.txt-for-Emacs-….zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. Create a folder named `gtdtxt` in your Emacs folder, usually `~/.emacs.d`, and copy `gtdtxt-mode.el` into it.
3. Add these lines to your Emacs init file:

   ```elisp
   (add-to-list 'load-path (expand-file-name "gtdtxt/" user-emacs-directory))
   (require 'gtdtxt-mode)
   ```

4. Restart Emacs and open your `inbox.txt`.

## Which files are recognized

The nine standard list filenames and the optional `contexts.txt`, where lines with a single saved `@context` are colored. For a list with another name, run `M-x gtdtxt-mode`.

## Technical details

- **Mode:** `gtdtxt-mode` is derived from `text-mode` and is added to `auto-mode-alist` for the exact list names.
- **Change a color:** customize the faces `gtdtxt-priority`, `gtdtxt-project`, `gtdtxt-context`, `gtdtxt-due`, `gtdtxt-planning`, `gtdtxt-link` and `gtdtxt-metadata`. Each has light and dark values.

## Uninstall

Remove the two lines from your init file, delete the `gtdtxt` folder and restart Emacs. Your lists stay as they are.

## Test from source

From this directory, run the ERT suite with:

```sh
emacs -Q --batch -L . -l gtdtxt-mode-test.el -f ert-run-tests-batch-and-exit
```

## License

[MIT](LICENSE).
