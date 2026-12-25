# PlainDo Quick Capture for Firefox: source for review

## Build

Built on Windows 10 x64 with Node.js 24.14.0 and npm 11.9.0. The build has no steps that depend on the operating system.

```sh
npm ci
npm run build
```

The add-on is then in `firefox/dist`. These are the files of the submitted XPI, byte for byte. `npm test` runs the tests.

## What the build does

`build.mjs` uses esbuild 0.28.2 to join the files in `src` and PlainDo Core into `background.js`, `capture.js` and `inline.js`. Nothing is minified. All other files are copied.

## Third-party code

- **PlainDo Core**, `@plaindo/gtdtxt-core` 0.1.10, MIT, by the same author. `vendor` has the npm package. Its source is in https://github.com/herenowgr/PlainDo-core. Only the Chrome version writes files with it. It is in the Firefox files because both versions share their source.
- **esbuild** is only a build tool and is not part of the add-on.

## Native messaging

The add-on uses a small program, `eu.plaindo.quick_capture`, which the user installs separately. It adds what the user saves to a text file on the same computer, because Firefox does not let an extension write to a chosen file. Its source is in https://github.com/herenowgr/PlainDO-addons/tree/main/plaindo-capture-helper.

- The add-on sends the title, the address and the selected text of a page, only when the user selects **Save page to Inbox** or **Save selection as note**. For this reason the manifest declares `browsingActivity` and `websiteContent`.
- Neither the add-on nor the program sends anything over the network.

## Try it

1. Download the helper from https://github.com/herenowgr/PlainDO-addons/releases. On Linux, run `./plaindo-capture-helper --install`. On Windows, open `PlainDo-Capture-Helper.exe`.
2. Create an empty file named `inbox.txt` in a new folder.
3. Select the toolbar button of the add-on and choose that folder.
4. Right-click a page and select **Save page to Inbox**. The page is now a line in `inbox.txt`.
