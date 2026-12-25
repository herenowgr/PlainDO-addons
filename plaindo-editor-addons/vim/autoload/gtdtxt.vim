function! gtdtxt#apply_colors() abort
  " PlainDo design system foreground values, with ANSI terminal fallbacks.
  let l:colors = &background ==# 'light'
        \ ? {
        \   'Priority': ['#855300', 'DarkYellow'],
        \   'Project': ['#6840A0', 'DarkMagenta'],
        \   'Context': ['#17665A', 'DarkCyan'],
        \   'Due': ['#AF2941', 'DarkRed'],
        \   'Planning': ['#315D16', 'DarkGreen'],
        \   'Link': ['#245CAA', 'DarkBlue'],
        \   'Metadata': ['#555D6D', 'DarkGray'],
        \   'Horizon2': ['#293F53', 'DarkGray'],
        \   'Horizon3': ['#365169', 'DarkGray'],
        \   'Horizon4': ['#425F7B', 'DarkGray'],
        \   'Horizon5': ['#4D6C89', 'DarkGray'],
        \ }
        \ : {
        \   'Priority': ['#FFC15D', 'Yellow'],
        \   'Project': ['#C4A0FF', 'Magenta'],
        \   'Context': ['#83E1D2', 'Cyan'],
        \   'Due': ['#FF8795', 'Red'],
        \   'Planning': ['#B4DC75', 'Green'],
        \   'Link': ['#A9C5FF', 'LightBlue'],
        \   'Metadata': ['#B2B2BC', 'LightGray'],
        \   'Horizon2': ['#C5D5E4', 'LightGray'],
        \   'Horizon3': ['#B0C6DD', 'LightGray'],
        \   'Horizon4': ['#97B6D3', 'LightGray'],
        \   'Horizon5': ['#81A5C9', 'LightGray'],
        \ }
  for [l:role, l:palette] in items(l:colors)
    execute 'highlight gtdtxt' . l:role . ' guifg=' . l:palette[0] . ' ctermfg=' . l:palette[1]
  endfor
endfunction
