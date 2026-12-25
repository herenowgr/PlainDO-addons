# GTD.txt for Vim and Neovim

Highlight priorities, project and context tags, due dates and links in GTD.txt lists.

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

You can also install the folder as a Vim package under `pack/plaindo/start/gtdtxt`.

## Which files are recognized

The nine standard list filenames and the optional `contexts.txt`, where lines with a single saved `@context` are colored. For a list with another name, run `:setlocal filetype=gtdtxt`.

In `horizons.txt`, the level tokens `h:2` through `h:5` have their own light and dark colors. Terminals without true color use a neutral fallback.

## Customize colors

Use the highlight groups `gtdtxtPriority`, `gtdtxtProject`, `gtdtxtContext`, `gtdtxtDue`, `gtdtxtPlanning`, `gtdtxtLink`, `gtdtxtMetadata` and `gtdtxtHorizon2` through `gtdtxtHorizon5`. The colors are applied again when you change the color scheme.

## Uninstall

Delete `autoload/gtdtxt.vim`, `ftdetect/gtdtxt.vim` and `syntax/gtdtxt.vim` from the same settings folder. Your lists stay as they are.

## Test from source

From this directory, run `vim -Nu NONE -i NONE -n -es -S test/syntax.vim`. The process exits with a nonzero status on a failed assertion.

## License

[MIT](LICENSE).
