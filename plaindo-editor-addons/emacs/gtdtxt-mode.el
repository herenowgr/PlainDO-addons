;;; gtdtxt-mode.el --- Syntax highlighting for GTD.txt lists -*- lexical-binding: t; coding: utf-8; -*-

;;; Commentary:
;; Syntax highlighting for the canonical GTD.txt list files.

;;; Code:

(require 'font-lock)

(defgroup gtdtxt nil "GTD.txt syntax highlighting." :group 'text)

(defface gtdtxt-priority
  '((((class color) (background light)) :foreground "#855300")
    (((class color) (background dark)) :foreground "#FFC15D")
    (t :inherit font-lock-constant-face))
  "Face for a leading priority." :group 'gtdtxt)

(defface gtdtxt-project
  '((((class color) (background light)) :foreground "#6840A0")
    (((class color) (background dark)) :foreground "#C4A0FF")
    (t :inherit font-lock-type-face))
  "Face for a project tag." :group 'gtdtxt)

(defface gtdtxt-context
  '((((class color) (background light)) :foreground "#17665A")
    (((class color) (background dark)) :foreground "#83E1D2")
    (t :inherit font-lock-variable-name-face))
  "Face for a context tag." :group 'gtdtxt)

(defface gtdtxt-due
  '((((class color) (background light)) :foreground "#AF2941")
    (((class color) (background dark)) :foreground "#FF8795")
    (t :inherit font-lock-warning-face))
  "Face for a due date field." :group 'gtdtxt)

(defface gtdtxt-link
  '((((class color) (background light)) :foreground "#245CAA")
    (((class color) (background dark)) :foreground "#A9C5FF")
    (t :inherit link))
  "Face for a link or record-reference field." :group 'gtdtxt)

(defface gtdtxt-planning
  '((((class color) (background light)) :foreground "#315D16")
    (((class color) (background dark)) :foreground "#B4DC75")
    (t :inherit font-lock-keyword-face))
  "Face for estimates, repeats, tickler dates and energy tags." :group 'gtdtxt)

(defface gtdtxt-metadata
  '((((class color) (background light)) :foreground "#555D6D")
    (((class color) (background dark)) :foreground "#B2B2BC")
    (t :inherit font-lock-comment-face))
  "Face for status, leading dates and other metadata." :group 'gtdtxt)

(defface gtdtxt-horizon-2
  '((((class color) (background light)) :foreground "#293F53")
    (((class color) (background dark)) :foreground "#C5D5E4")
    (t :inherit gtdtxt-metadata))
  "Face for H2 Areas of Focus." :group 'gtdtxt)

(defface gtdtxt-horizon-3
  '((((class color) (background light)) :foreground "#365169")
    (((class color) (background dark)) :foreground "#B0C6DD")
    (t :inherit gtdtxt-metadata))
  "Face for H3 Goals." :group 'gtdtxt)

(defface gtdtxt-horizon-4
  '((((class color) (background light)) :foreground "#425F7B")
    (((class color) (background dark)) :foreground "#97B6D3")
    (t :inherit gtdtxt-metadata))
  "Face for H4 Vision." :group 'gtdtxt)

(defface gtdtxt-horizon-5
  '((((class color) (background light)) :foreground "#4D6C89")
    (((class color) (background dark)) :foreground "#81A5C9")
    (t :inherit gtdtxt-metadata))
  "Face for H5 Purpose and Principles." :group 'gtdtxt)

(defconst gtdtxt--collection-text-files
  '("inbox.txt" "todo.txt" "projects.txt" "waitingfor.txt" "somedaymaybe.txt"
    "ticklers.txt" "reference.txt" "horizons.txt" "done.txt" "contexts.txt"))

(defconst gtdtxt--token-regexp
  (concat "[^" (string 9 10 11 12 13 32 #xA0 #x1680 #x2000 #x2001 #x2002
                      #x2003 #x2004 #x2005 #x2006 #x2007 #x2008 #x2009 #x200A
                      #x2028 #x2029 #x202F #x205F #x3000 #xFEFF) "]+")
  "Regexp for one token, with the whitespace characters from GTD.txt grammar.")

(defconst gtdtxt--date-regexp "\\`[0-9]\\{4\\}-[0-9]\\{2\\}-[0-9]\\{2\\}\\'")
(defconst gtdtxt--energy-tags '("@lowenergy" "@mediumenergy" "@highenergy"))
(defconst gtdtxt--horizon-faces
  '(("h:2" . gtdtxt-horizon-2) ("h:3" . gtdtxt-horizon-3)
    ("h:4" . gtdtxt-horizon-4) ("h:5" . gtdtxt-horizon-5)))

(defun gtdtxt--body-face (token horizons)
  "Return the face for body TOKEN, with HORIZONS enabling the h field."
  (let ((case-fold-search nil))
    (cond
     ((and (> (length token) 1) (eq (aref token 0) ?+)
           (not (string-match-p "\\`[+][0-9]+\\'" token)))
      'gtdtxt-project)
     ((member token gtdtxt--energy-tags) 'gtdtxt-planning)
     ((and (> (length token) 1) (eq (aref token 0) ?@)) 'gtdtxt-context)
     ((let ((case-fold-search t)) (string-match-p "\\`https?://" token)) nil)
     ((and horizons (cdr (assoc token gtdtxt--horizon-faces))))
     ((string-match "\\`\\([A-Za-z][A-Za-z0-9_-]*\\):\\(.*\\)\\'" token)
      (let ((key (match-string 1 token))
            (value (match-string 2 token)))
        (when (and (or (> (length value) 0) (equal key "after"))
                   (or horizons (not (equal key "h"))))
          (cond
           ((equal key "due") 'gtdtxt-due)
           ((member key '("est" "rec" "t")) 'gtdtxt-planning)
           ((member key '("url" "file" "path" "id" "parent" "after" "area")) 'gtdtxt-link)
           (t 'gtdtxt-metadata))))))))

(defun gtdtxt--record-spans (start end horizons)
  "Return (START END FACE) spans for the record between START and END.
HORIZONS is non-nil in horizons.txt."
  (save-excursion
    (goto-char start)
    (let* ((closed (and (< (1+ start) end)
                        (eq (char-after start) ?x)
                        (eq (char-after (1+ start)) ?\s)))
           (tokens (let (found)
                     (while (re-search-forward gtdtxt--token-regexp end t)
                       (push (list (match-beginning 0) (match-end 0)
                                   (match-string-no-properties 0)) found))
                     (nreverse found)))
           (dates (if closed 2 1))
           (case-fold-search nil)
           spans)
      (when closed
        (push (list start (1+ start) 'gtdtxt-metadata) spans)
        (pop tokens))
      (when (and tokens (string-match-p "\\`([A-Z])\\'" (nth 2 (car tokens))))
        (let ((priority (pop tokens)))
          (push (list (car priority) (cadr priority) 'gtdtxt-priority) spans)))
      (while (and (> dates 0) tokens
                  (string-match-p gtdtxt--date-regexp (nth 2 (car tokens))))
        (let ((date (pop tokens)))
          (push (list (car date) (cadr date) 'gtdtxt-metadata) spans))
        (setq dates (1- dates)))
      (dolist (token tokens)
        (let ((face (gtdtxt--body-face (nth 2 token) horizons)))
          (when face
            (push (list (car token) (cadr token) face) spans))))
      (nreverse spans))))

(defconst gtdtxt--context-control-regexp (concat "[" (string 0) "-" (string 31 127) "]"))

(defun gtdtxt--context-spans (start end)
  "Return a context span if START to END is a saved context line."
  (save-excursion
    (goto-char start)
    (when (re-search-forward gtdtxt--token-regexp end t)
      (let ((from (match-beginning 0))
            (to (match-end 0))
            (token (match-string-no-properties 0)))
        (when (and (> (length token) 1) (eq (aref token 0) ?@)
                   (not (member token gtdtxt--energy-tags))
                   (not (string-match-p gtdtxt--context-control-regexp token))
                   (not (re-search-forward gtdtxt--token-regexp end t)))
          (list (list from to 'gtdtxt-context)))))))

(defun gtdtxt--line-spans ()
  "Return fontification spans for the current line, including lone CR records."
  (let* ((start (line-beginning-position))
         (end (line-end-position))
         (filename (and buffer-file-name (file-name-nondirectory buffer-file-name)))
         (spans (cond ((equal filename "contexts.txt") #'gtdtxt--context-spans)
                      ((equal filename "horizons.txt")
                       (lambda (from to) (gtdtxt--record-spans from to t)))
                      (t (lambda (from to) (gtdtxt--record-spans from to nil))))))
    (save-excursion
      (goto-char start)
      (let (parts)
        (while (search-forward "\r" end t)
          (push (funcall spans start (1- (point))) parts)
          (setq start (point)))
        (push (funcall spans start end) parts)
        (apply #'append (nreverse parts))))))

(defvar-local gtdtxt--font-lock-cache nil)
(defvar-local gtdtxt--font-lock-face nil)

(defun gtdtxt--font-lock-next (limit)
  "Find the next GTD.txt span from point to LIMIT for Font Lock."
  (catch 'matched
    (while (< (point) limit)
      (let* ((start (point))
             (tick (buffer-chars-modified-tick))
             (pending (if (and (equal start (nth 0 gtdtxt--font-lock-cache))
                               (equal tick (nth 1 gtdtxt--font-lock-cache)))
                          (nth 2 gtdtxt--font-lock-cache)
                        (gtdtxt--line-spans))))
        (while (and pending (< (caar pending) start))
          (pop pending))
        (when (and pending (<= (cadar pending) limit))
          (let ((span (pop pending)))
            (goto-char (cadr span))
            (setq gtdtxt--font-lock-face (nth 2 span)
                  gtdtxt--font-lock-cache (list (point) tick pending))
            (set-match-data (list (car span) (cadr span)))
            (throw 'matched t)))
        (goto-char (min limit (1+ (line-end-position))))))))

(defconst gtdtxt--font-lock-keywords
  '((gtdtxt--font-lock-next (0 gtdtxt--font-lock-face))))

;;;###autoload
(define-derived-mode gtdtxt-mode text-mode "GTD.txt"
  "Highlight GTD.txt record syntax."
  (setq-local font-lock-defaults '(gtdtxt--font-lock-keywords t)))

(defun gtdtxt--auto-mode ()
  "Select GTD.txt mode for an exact collection filename."
  ;; Emacs may retry auto-mode-alist case-insensitively on some systems.
  (if (member (file-name-nondirectory buffer-file-name) gtdtxt--collection-text-files)
      (gtdtxt-mode)
    (text-mode)))

(add-to-list 'auto-mode-alist
             (cons (concat "\\(?:\\`\\|[/\\\\]\\)" (regexp-opt gtdtxt--collection-text-files) "\\'")
                   #'gtdtxt--auto-mode))

(provide 'gtdtxt-mode)
;;; gtdtxt-mode.el ends here
