import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createHighlightRanges, palette } from './highlighting.mjs';

// Use the pinned Core already installed for the Obsidian add-on.
const parentURL = new URL('../plaindo-obsidian/package.json', import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier, specifier.startsWith('@plaindo/gtdtxt-core') ? { ...context, parentURL } : context);
  },
});
const { parseRecord, contextsFile, readContexts } = await import('@plaindo/gtdtxt-core');
const { isContextToken, isProjectToken, metadataToken, datePattern } = await import('@plaindo/gtdtxt-core/parser/tokens');
const { isEnergyContext } = await import('@plaindo/gtdtxt-core/rules/energy');
hooks.deregister();

const highlight = createHighlightRanges({ parseRecord, isContextToken, isProjectToken, metadataToken, datePattern, contextsFile, readContexts, isEnergyContext });

function tagged(line, file) {
  return highlight(line, file).map(({ from, to, role }) => [line.slice(from, to), role]);
}

test('highlights positional priority and calendar-shaped dates on a closed record', () => {
  assert.deepEqual(tagged('x (A) 2027-02-30 2027-02-10 Write (B) 2027-03-05 status:cancelled'), [
    ['x', 'metadata'],
    ['(A)', 'priority'],
    ['2027-02-30', 'metadata'],
    ['2027-02-10', 'metadata'],
    ['status:cancelled', 'metadata'],
  ]);
  assert.deepEqual(tagged('x 2027-02-10 (B) Complete item'), [
    ['x', 'metadata'],
    ['2027-02-10', 'metadata'],
  ]);
});

test('requires a literal close marker and stops after the open record creation date', () => {
  assert.deepEqual(tagged('x\t(A) 2027-02-10 Report x'), []);
  assert.deepEqual(tagged(' x (A) 2027-02-10 Report x'), []);
  assert.deepEqual(tagged('X (A) 2027-02-10 Report x'), []);
  assert.deepEqual(tagged('(A) 2027-02-10 2027-02-11 Report'), [
    ['(A)', 'priority'],
    ['2027-02-10', 'metadata'],
  ]);
  assert.deepEqual(tagged('x (Z) Note 2027-02-10'), [['x', 'metadata'], ['(Z)', 'priority']]);
});

test('classifies Unicode tags and preserves precise UTF-16 offsets', () => {
  const line = '📞 Call\u00a0+έργο @τηλέφωνο. @team:ops + @ name@example.org';
  assert.deepEqual(highlight(line), [
    { from: 8, to: 13, role: 'project' },
    { from: 14, to: 24, role: 'context' },
    { from: 25, to: 34, role: 'context' },
  ]);
});

test('uses metadata recognition before assigning a role to defined and unknown keys', () => {
  const line = 'HTTPS://example.org:8443 url:https://example.org:8443 file:files/plan.pdf path:D:/notes id:t12 parent:t1 after: area:h7 due:tomorrow DUE:today due: who:Renée rec:1w t:2027-01-01 est:2h custom:unknown h:2 Note: 10:30';
  assert.deepEqual(tagged(line), [
    ['url:https://example.org:8443', 'link'],
    ['file:files/plan.pdf', 'link'],
    ['path:D:/notes', 'link'],
    ['id:t12', 'link'],
    ['parent:t1', 'link'],
    ['after:', 'link'],
    ['area:h7', 'link'],
    ['due:tomorrow', 'due'],
    ['DUE:today', 'metadata'],
    ['who:Renée', 'metadata'],
    ['rec:1w', 'planning'],
    ['t:2027-01-01', 'planning'],
    ['est:2h', 'planning'],
    ['custom:unknown', 'metadata'],
  ]);
  assert.deepEqual(tagged('\t  '), []);
});

test('highlights only exact horizon levels in horizons.txt', () => {
  const line = 'Focus h:2 h:3 h:4 h:5 h:1 h:6 h:02 h: H:3 area:h8';
  assert.deepEqual(tagged(line, 'horizons.txt'), [
    ['h:2', 'horizon2'],
    ['h:3', 'horizon3'],
    ['h:4', 'horizon4'],
    ['h:5', 'horizon5'],
    ['h:1', 'metadata'],
    ['h:6', 'metadata'],
    ['h:02', 'metadata'],
    ['H:3', 'metadata'],
    ['area:h8', 'link'],
  ]);
  assert.deepEqual(tagged(line, 'todo.txt'), [['H:3', 'metadata'], ['area:h8', 'link']]);
});

test('highlights only saved context lines in the optional context catalog', () => {
  assert.deepEqual(highlight('\uFEFF  @τηλέφωνο\t', contextsFile), [{ from: 3, to: 12, role: 'context' }]);
  assert.deepEqual(tagged('@team:ops', contextsFile), [['@team:ops', 'context']]);
  for (const line of ['@', '@phone and notes', 'Notes @phone', '@phone @office', '+project', 'due:2026-12-22', '@lowenergy']) {
    assert.deepEqual(tagged(line, contextsFile), [], line);
  }
  assert.deepEqual(tagged('Call @phone due:2026-12-22', 'todo.txt'), [['@phone', 'context'], ['due:2026-12-22', 'due']]);
});

test('uses the PlainDo desktop palette and keeps the extra syntax roles', () => {
  assert.deepEqual(palette, {
    priority: { light: '#855300', dark: '#FFC15D' },
    project: { light: '#6840A0', dark: '#C4A0FF' },
    context: { light: '#17665A', dark: '#83E1D2' },
    due: { light: '#AF2941', dark: '#FF8795' },
    planning: { light: '#315D16', dark: '#B4DC75' },
    link: { light: '#245CAA', dark: '#A9C5FF' },
    metadata: { light: '#555D6D', dark: '#B2B2BC' },
    horizon2: { light: '#293F53', dark: '#C5D5E4' },
    horizon3: { light: '#365169', dark: '#B0C6DD' },
    horizon4: { light: '#425F7B', dark: '#97B6D3' },
    horizon5: { light: '#4D6C89', dark: '#81A5C9' },
  });
});

test('highlights reserved energy in records and keeps regular contexts separate', () => {
  assert.deepEqual(tagged('@lowenergy @mediumenergy @highenergy @Lowenergy @phone EST:3m est:'), [
    ['@lowenergy', 'planning'], ['@mediumenergy', 'planning'], ['@highenergy', 'planning'],
    ['@Lowenergy', 'context'], ['@phone', 'context'], ['EST:3m', 'metadata'],
  ]);
});
