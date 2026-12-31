if exists('b:current_syntax')
  finish
endif

syntax case match

" Match the same Unicode whitespace set as the GTD.txt Core tokenizer.
let s:whitespace = '\x09-\x0d \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
let s:space = '[' . s:whitespace . ']'
let s:character = '[^' . s:whitespace . ']'
let s:start = '\%(^\|' . s:space . '\)\@<='
let s:end = '\%($\|' . s:space . '\)\@='
let s:energy = '\%(lowenergy\|mediumenergy\|highenergy\)'

call gtdtxt#apply_colors()
augroup gtdtxtSyntaxColors
  autocmd!
  autocmd ColorScheme * call gtdtxt#apply_colors()
  autocmd OptionSet background call gtdtxt#apply_colors()
augroup END

if expand('%:t') ==# 'contexts.txt'
  let s:saved_character = '[^' . s:whitespace . '\x00-\x1f\x7f]'
  execute 'syntax match gtdtxtContext /^' . s:space . '*\zs@\%(' . s:energy . s:space . '*$\)\@!'
        \ . s:saved_character . '\+\ze' . s:space . '*$/'
  let b:current_syntax = 'gtdtxt'
  finish
endif

execute 'syntax match gtdtxtProject /' . s:start . '+\%([0-9]\+' . s:end . '\)\@!' . s:character . '\+/'
execute 'syntax match gtdtxtContext /' . s:start . '@' . s:character . '\+/'

let s:not_url = '\%([Hh][Tt][Tt][Pp][Ss]\?:\/\/\)\@!'
let s:horizon = expand('%:t') ==# 'horizons.txt'
let s:metadata = s:horizon ? '' : '\%(h:\)\@!'
execute 'syntax match gtdtxtMetadata /' . s:start . s:not_url . s:metadata
      \ . '[A-Za-z][A-Za-z0-9_-]*:' . s:character . '\+/'
if s:horizon
  for s:level in range(2, 5)
    execute 'syntax match gtdtxtHorizon' . s:level . ' /' . s:start . 'h:' . s:level . s:end . '/'
  endfor
endif
execute 'syntax match gtdtxtLink /' . s:start
      \ . '\%(url\|file\|path\|id\|parent\|after\|area\):' . s:character . '\+/'
execute 'syntax match gtdtxtLink /' . s:start . 'after:' . s:end . '/'
execute 'syntax match gtdtxtDue /' . s:start . 'due:' . s:character . '\+/'
execute 'syntax match gtdtxtPlanning /' . s:start . '\%(est\|rec\|t\):' . s:character . '\+/'
execute 'syntax match gtdtxtPlanning /' . s:start . '@' . s:energy . s:end . '/'

" Completion is the exact leading "x " marker. Only prefix dates receive
" the metadata color: one on open records and two on closed records.
let s:open = '^\%(x \)\@!' . s:space . '*'
let s:closed = '^x ' . s:space . '*'
let s:priority = '([A-Z])'
let s:optional_priority = '\%(' . s:priority . s:space . '\+\)\='
let s:date = '\d\{4}-\d\{2}-\d\{2}'
syntax match gtdtxtMetadata /^x\ze /
execute 'syntax match gtdtxtPriority /\%(' . s:open . '\|' . s:closed . '\)\@<=' . s:priority . s:end . '/'
execute 'syntax match gtdtxtMetadata /\%(' . s:open . s:optional_priority . '\)\@<=' . s:date . s:end . '/'
execute 'syntax match gtdtxtMetadata /\%(' . s:closed . s:optional_priority
      \ . '\%(' . s:date . s:space . '\+\)\=\)\@<=' . s:date . s:end . '/'

let b:current_syntax = 'gtdtxt'
