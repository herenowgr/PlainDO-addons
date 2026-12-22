# GTD.txt for Vim and Neovim

**See what matters in your list at a glance.** Priorities, projects, contexts, due dates and links each get their own color. The files stay plain text, and the add-on never changes them.

**You need:** Vim or Neovim on Windows, macOS or Linux.

## Install

1. Download `GTD.txt-for-Vim-Neovim-….zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. Copy the folders `autoload`, `ftdetect` and `syntax` into your editor's settings folder. Create it if it does not exist:

   | Editor | Settings folder |
   | --- | --- |
   | Vim on Windows | `%USERPROFILE%\vimfiles` |
   | Vim on macOS and Linux | `~/.vim` |
   | Neovim | The folder shown by `:echo stdpath('config')` |

3. Restart the editor and open your `inbox.txt`.

If you see no colors, run `:syntax enable`. For the exact PlainDo colors, your terminal needs true color and `:set termguicolors`. The `background` setting selects the light or dark colors.

## Which files are recognized

The nine standard list filenames and the optional `contexts.txt`, where lines with a single saved `@context` are colored. For a list with another name, run `:setlocal filetype=gtdtxt`.

## Technical details

- **Files:** `ftdetect` recognizes the list names, `syntax` has the patterns, and `autoload` sets the colors.
- **Change a color:** the highlight groups are `gtdtxtPriority`, `gtdtxtProject`, `gtdtxtContext`, `gtdtxtDue`, `gtdtxtPlanning`, `gtdtxtLink` and `gtdtxtMetadata`.
- **Themes:** the colors follow `background` and are applied again when you change the color scheme.
- **Package managers:** the folder also works as a package under `pack/plaindo/start/gtdtxt`.

## Uninstall

Delete `autoload/gtdtxt.vim`, `ftdetect/gtdtxt.vim` and `syntax/gtdtxt.vim` from the same settings folder. Your lists stay as they are.

## Test from source

From this directory, run `vim -Nu NONE -i NONE -n -es -S test/syntax.vim`. The process exits with a nonzero status on a failed assertion.

## License

[MIT](LICENSE).
