autocmd BufRead,BufNewFile inbox.txt,todo.txt,projects.txt,waitingfor.txt,somedaymaybe.txt,ticklers.txt,reference.txt,horizons.txt,done.txt,contexts.txt
      \ if expand('<afile>:t') ==# tolower(expand('<afile>:t')) | setlocal filetype=gtdtxt | endif
