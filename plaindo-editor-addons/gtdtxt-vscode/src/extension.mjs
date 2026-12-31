import { basename } from 'node:path/posix';
import * as vscode from 'vscode';
import { collectionFiles, contextsFile, parseRecord, readContexts } from '@plaindo/gtdtxt-core';
import { datePattern, isContextToken, isProjectToken, metadataToken } from '@plaindo/gtdtxt-core/parser/tokens';
import { isEnergyContext } from '@plaindo/gtdtxt-core/rules/energy';
import { createHighlightRanges, palette } from '../../../plaindo-shared-syntax/highlighting.mjs';

const languageId = 'gtdtxt';
const highlightRanges = createHighlightRanges({ parseRecord, datePattern, isContextToken, isProjectToken, metadataToken, contextsFile, readContexts, isEnergyContext });

export function activate(context) {
  const decorated = new WeakSet();
  const styles = new Map(Object.keys(palette).map((role) => [
    role,
    vscode.window.createTextEditorDecorationType({
      color: new vscode.ThemeColor(`gtdtxt.${role}`),
      rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
    }),
  ]));

  function update(editor) {
    const { document } = editor;
    if (document.languageId !== languageId) {
      if (decorated.delete(editor)) {
        for (const style of styles.values()) editor.setDecorations(style, []);
      }
      return;
    }

    const basenameForParser = basename(document.uri.path);
    const file = basenameForParser === contextsFile || collectionFiles.includes(basenameForParser) ? basenameForParser : undefined;
    const rangesByRole = new Map([...styles.keys()].map((role) => [role, []]));
    const visited = new Set();
    for (const { start, end } of editor.visibleRanges) {
      for (let line = start.line; line <= end.line && line < document.lineCount; line += 1) {
        if (visited.has(line)) continue;
        visited.add(line);
        for (const { from, to, role } of highlightRanges(document.lineAt(line).text, file)) {
          rangesByRole.get(role).push(new vscode.Range(line, from, line, to));
        }
      }
    }

    for (const [role, style] of styles) editor.setDecorations(style, rangesByRole.get(role));
    decorated.add(editor);
  }

  function updateDocument(document) {
    const uri = document.uri.toString();
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === uri) update(editor);
    }
  }

  context.subscriptions.push(
    ...styles.values(),
    vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(update)),
    vscode.window.onDidChangeTextEditorVisibleRanges(({ textEditor }) => update(textEditor)),
    vscode.workspace.onDidOpenTextDocument(updateDocument),
    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      if (contentChanges.length) updateDocument(document);
    }),
  );
  vscode.window.visibleTextEditors.forEach(update);
}
