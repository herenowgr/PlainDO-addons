set nocompatible
set encoding=utf-8
let s:runtime = fnamemodify(expand('<sfile>:p'), ':h:h')
execute 'set runtimepath^=' . fnameescape(s:runtime)
filetype on
syntax enable

function! s:assert_token(line, text, group) abort
  let l:column = stridx(getline(a:line), a:text) + 1
  call assert_true(l:column > 0, 'Fixture token ' . a:text)
  let l:first = synIDattr(synID(a:line, l:column, 1), 'name')
  let l:last = synIDattr(synID(a:line, l:column + strlen(a:text) - 1, 1), 'name')
  call assert_equal(a:group, l:first, 'First byte of ' . a:text)
  call assert_equal(a:group, l:last, 'Last byte of ' . a:text)
endfunction

execute 'edit ' . fnameescape(tempname() . '/todo.txt')
call assert_equal('gtdtxt', &filetype)
let s:rows = [
      \ '(A) 2026-12-19 Prepare +workshop @phone due:2026-12-22 est:20m url:https://example.com',
      \ 'x (B) 2026-12-23 2026-12-19 Send id:t1 after:t2 file:notes.txt',
      \ 'X (C) abc+mine person@example.com https://example.com HTTP://example.com/path',
      \ "Read\u00a0+έργο\u2003@τηλέφωνο due: after: h:3 unknown:value",
      \ '2026-02-31 2026-12-23 (X) Some text',
      \ 'Plan rec:1w t:2026-12-22 @lowenergy @mediumenergy @highenergy @LowEnergy @highenergyish EST:2h',
      \ 'Empty t: rec: est:',
      \ "+30 Call +302101234567\u00a0+2027Plan +３０ @30 +",
      \ ]
call setline(1, s:rows)
call s:assert_token(1, '(A)', 'gtdtxtPriority')
call s:assert_token(1, '2026-12-19', 'gtdtxtMetadata')
call s:assert_token(1, 'Prepare', '')
call s:assert_token(1, '+workshop', 'gtdtxtProject')
call s:assert_token(1, '@phone', 'gtdtxtContext')
call s:assert_token(1, 'due:2026-12-22', 'gtdtxtDue')
call s:assert_token(1, 'est:20m', 'gtdtxtPlanning')
call s:assert_token(1, 'url:https://example.com', 'gtdtxtLink')
call s:assert_token(2, 'x', 'gtdtxtMetadata')
call s:assert_token(2, '(B)', 'gtdtxtPriority')
call s:assert_token(2, '2026-12-23', 'gtdtxtMetadata')
call s:assert_token(2, '2026-12-19', 'gtdtxtMetadata')
call s:assert_token(2, 'after:t2', 'gtdtxtLink')
call s:assert_token(2, 'file:notes.txt', 'gtdtxtLink')
call s:assert_token(3, '(C)', '')
call s:assert_token(3, 'abc+mine', '')
call s:assert_token(3, 'person@example.com', '')
call s:assert_token(3, 'https://example.com', '')
call s:assert_token(3, 'HTTP://example.com/path', '')
call s:assert_token(4, '+έργο', 'gtdtxtProject')
call s:assert_token(4, '@τηλέφωνο', 'gtdtxtContext')
call s:assert_token(4, 'due:', '')
call s:assert_token(4, 'after:', 'gtdtxtLink')
call s:assert_token(4, 'h:3', '')
call s:assert_token(4, 'unknown:value', 'gtdtxtMetadata')
call s:assert_token(5, '2026-02-31', 'gtdtxtMetadata')
call s:assert_token(5, '2026-12-23', '')
call s:assert_token(5, '(X)', '')
call s:assert_token(6, 'rec:1w', 'gtdtxtPlanning')
call s:assert_token(6, 't:2026-12-22', 'gtdtxtPlanning')
call s:assert_token(6, '@lowenergy', 'gtdtxtPlanning')
call s:assert_token(6, '@mediumenergy', 'gtdtxtPlanning')
call s:assert_token(6, '@highenergy', 'gtdtxtPlanning')
call s:assert_token(6, '@LowEnergy', 'gtdtxtContext')
call s:assert_token(6, '@highenergyish', 'gtdtxtContext')
call s:assert_token(6, 'EST:2h', 'gtdtxtMetadata')
call s:assert_token(7, 't:', '')
call s:assert_token(7, 'rec:', '')
call s:assert_token(7, 'est:', '')
call s:assert_token(8, '+30', '')
call s:assert_token(8, '+302101234567', '')
call s:assert_token(8, '+2027Plan', 'gtdtxtProject')
call s:assert_token(8, '+３０', 'gtdtxtProject')
call s:assert_token(8, '@30', 'gtdtxtContext')

set background=dark
doautocmd OptionSet background
call assert_equal('#ffc15d', tolower(synIDattr(hlID('gtdtxtPriority'), 'fg#', 'gui')))
call assert_equal('#b4dc75', tolower(synIDattr(hlID('gtdtxtPlanning'), 'fg#', 'gui')))
set background=light
doautocmd OptionSet background
call assert_equal('#855300', tolower(synIDattr(hlID('gtdtxtPriority'), 'fg#', 'gui')))
call assert_equal('#315d16', tolower(synIDattr(hlID('gtdtxtPlanning'), 'fg#', 'gui')))
highlight clear gtdtxtPriority
doautocmd ColorScheme
call assert_equal('#855300', tolower(synIDattr(hlID('gtdtxtPriority'), 'fg#', 'gui')))

execute 'edit! ' . fnameescape(tempname() . '/horizons.txt')
call assert_equal('gtdtxt', &filetype)
call setline(1, ["Area\u00a0h:2\u2003id:h7 parent:h8 +workshop @phone due:today", 'Goal h:3', 'Vision h:4', 'Purpose h:5',
      \ 'Other h:05 h:6 h:4! H:3'])
for s:level in range(2, 5)
  call s:assert_token(s:level - 1, 'h:' . s:level, 'gtdtxtHorizon' . s:level)
endfor
call s:assert_token(1, 'id:h7', 'gtdtxtLink')
call s:assert_token(1, 'parent:h8', 'gtdtxtLink')
call s:assert_token(1, '+workshop', 'gtdtxtProject')
call s:assert_token(1, '@phone', 'gtdtxtContext')
call s:assert_token(1, 'due:today', 'gtdtxtDue')
for s:invalid in ['h:05', 'h:6', 'h:4!', 'H:3']
  call s:assert_token(5, s:invalid, 'gtdtxtMetadata')
endfor
let s:light = ['#293f53', '#365169', '#425f7b', '#4d6c89']
let s:dark = ['#c5d5e4', '#b0c6dd', '#97b6d3', '#81a5c9']
for s:background in ['light', 'dark']
  execute 'set background=' . s:background
  doautocmd OptionSet background
  for s:level in range(2, 5)
    let s:group = hlID('gtdtxtHorizon' . s:level)
    let s:expected = s:background ==# 'light' ? s:light : s:dark
    call assert_equal(s:expected[s:level - 2], tolower(synIDattr(s:group, 'fg#', 'gui')))
  endfor
endfor

execute 'edit! ' . fnameescape(tempname() . '/notes.txt')
call assert_notequal('gtdtxt', &filetype)
call setline(1, '(A) +plain @plain')
call s:assert_token(1, '+plain', '')
setlocal filetype=gtdtxt
call s:assert_token(1, '+plain', 'gtdtxtProject')

execute 'edit! ' . fnameescape(tempname() . '/contexts.txt')
call assert_equal('gtdtxt', &filetype)
call setline(1, ["\ufeff@phone", " \t@τηλέφωνο \u00a0", '@', '@work @home', 'Note @home',
      \ '+project', '@lowenergy', '@LowEnergy', "@bad\x7f"])
call s:assert_token(1, '@phone', 'gtdtxtContext')
call s:assert_token(2, '@τηλέφωνο', 'gtdtxtContext')
call s:assert_token(3, '@', '')
call s:assert_token(4, '@work', '')
call s:assert_token(5, '@home', '')
call s:assert_token(6, '+project', '')
call s:assert_token(7, '@lowenergy', '')
call s:assert_token(8, '@LowEnergy', 'gtdtxtContext')
call s:assert_token(9, '@bad', '')

execute 'edit! ' . fnameescape(tempname() . '/my-contexts.txt')
call assert_notequal('gtdtxt', &filetype)

if !empty(v:errors)
  for s:error in v:errors
    echomsg s:error
  endfor
  cquit
endif
qa!
