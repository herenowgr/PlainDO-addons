;;; gtdtxt-mode-test.el --- Tests for GTD.txt mode -*- lexical-binding: t; coding: utf-8; -*-

(require 'ert)
(require 'gtdtxt-mode)

(defun gtdtxt-test--highlighted (contents &optional filename)
  "Fontify CONTENTS as FILENAME and collect the actual Font Lock faces."
  (with-temp-buffer
    (setq buffer-file-name (or filename "todo.txt"))
    (insert contents)
    (gtdtxt-mode)
    (font-lock-ensure)
    (let ((position (point-min)) tagged)
      (while (< position (point-max))
        (let ((face (get-text-property position 'face))
              (end (next-single-property-change position 'face nil (point-max))))
          (when face
            (push (list (buffer-substring-no-properties position end) face) tagged))
          (setq position end)))
      (nreverse tagged))))

(ert-deftest gtdtxt-font-lock-positional-prefix ()
  (should (equal (gtdtxt-test--highlighted
                  "x (A) 2027-02-30 2027-02-10 Write (B) 2027-03-05 status:cancelled")
                 '(("x" gtdtxt-metadata) ("(A)" gtdtxt-priority)
                   ("2027-02-30" gtdtxt-metadata) ("2027-02-10" gtdtxt-metadata)
                   ("status:cancelled" gtdtxt-metadata))))
  (should (equal (gtdtxt-test--highlighted "(Z) 2027-02-10 2027-03-05 Report")
                 '(("(Z)" gtdtxt-priority) ("2027-02-10" gtdtxt-metadata))))
  (should-not (gtdtxt-test--highlighted "x\t(A) 2027-02-10\n x (A) 2027-02-10\nX (A) 2027-02-10")))

(ert-deftest gtdtxt-font-lock-exact-tags-and-metadata ()
  (should (equal (gtdtxt-test--highlighted
                  (concat "📞 Call" (string #xA0) "+έργο @τηλέφωνο. @team:ops + @ name@example.org "
                          "https://example.org HTTPS://example.org:8443 url:https://example.org/file "
                          "file:files/plan.pdf path:D:/notes id:t12 parent:t1 after: area:h7 "
                          "due:tomorrow DUE:today due: who:Renée rec:1w t:2027-01-01 est:2h custom:unknown h:2 Note: 10:30"))
                 '(("+έργο" gtdtxt-project) ("@τηλέφωνο." gtdtxt-context)
                   ("@team:ops" gtdtxt-context) ("url:https://example.org/file" gtdtxt-link)
                   ("file:files/plan.pdf" gtdtxt-link) ("path:D:/notes" gtdtxt-link)
                   ("id:t12" gtdtxt-link) ("parent:t1" gtdtxt-link) ("after:" gtdtxt-link)
                   ("area:h7" gtdtxt-link) ("due:tomorrow" gtdtxt-due) ("DUE:today" gtdtxt-metadata)
                   ("who:Renée" gtdtxt-metadata) ("rec:1w" gtdtxt-planning)
                   ("t:2027-01-01" gtdtxt-planning) ("est:2h" gtdtxt-planning)
                   ("custom:unknown" gtdtxt-metadata)))))

(ert-deftest gtdtxt-font-lock-numeric-project-exception ()
  (should (equal (gtdtxt-test--highlighted "Call +30 210 1234567 +2027Plan +３０ @30 +302101234567")
                 '(("+2027Plan" gtdtxt-project) ("+３０" gtdtxt-project) ("@30" gtdtxt-context)))))

(ert-deftest gtdtxt-font-lock-exact-planning-tokens ()
  (should (equal (gtdtxt-test--highlighted
                  "Plan @lowenergy @mediumenergy @highenergy @LowEnergy @highenergyish EST:2h t: rec: est:")
                 '(("@lowenergy" gtdtxt-planning) ("@mediumenergy" gtdtxt-planning)
                   ("@highenergy" gtdtxt-planning) ("@LowEnergy" gtdtxt-context)
                   ("@highenergyish" gtdtxt-context) ("EST:2h" gtdtxt-metadata)))))

(ert-deftest gtdtxt-font-lock-horizons-and-mixed-endings ()
  (should (equal (gtdtxt-test--highlighted
                  "h:2\u00a0h:3 h:4 h:5 h:05 h:6 h:4! H:3 parent:h8 +workshop @phone due:today"
                  "horizons.txt")
                 '(("h:2" gtdtxt-horizon-2) ("h:3" gtdtxt-horizon-3)
                   ("h:4" gtdtxt-horizon-4) ("h:5" gtdtxt-horizon-5)
                   ("h:05" gtdtxt-metadata) ("h:6" gtdtxt-metadata)
                   ("h:4!" gtdtxt-metadata) ("H:3" gtdtxt-metadata)
                   ("parent:h8" gtdtxt-link) ("+workshop" gtdtxt-project)
                   ("@phone" gtdtxt-context) ("due:today" gtdtxt-due))))
  (should-not (gtdtxt-test--highlighted "h:2 h:3 h:4 h:5"))
  (should (equal (gtdtxt-test--highlighted "One\rx (A) Close\r\n(B) Reopen\n+project")
                 '(("x" gtdtxt-metadata) ("(A)" gtdtxt-priority) ("(B)" gtdtxt-priority)
                   ("+project" gtdtxt-project)))))

(ert-deftest gtdtxt-font-lock-refreshes-while-editing ()
  (with-temp-buffer
    (insert "x (A) Close")
    (gtdtxt-mode)
    (font-lock-ensure)
    (should (eq (get-text-property 1 'face) 'gtdtxt-metadata))
    (goto-char 2)
    (delete-char 1)
    (insert "\t")
    (font-lock-flush)
    (font-lock-ensure)
    (should-not (get-text-property 1 'face))
    (should-not (get-text-property 3 'face))))

(ert-deftest gtdtxt-font-lock-saved-contexts ()
  (should (equal (gtdtxt-test--highlighted
                  "\uFEFF@phone\r \t@τηλέφωνο \n\n@\n@work @home\nNote @home\n+project\n@lowenergy\n@LowEnergy\n@bad\x7f\n"
                  "contexts.txt")
                 '(("@phone" gtdtxt-context) ("@τηλέφωνο" gtdtxt-context)
                   ("@LowEnergy" gtdtxt-context)))))

(ert-deftest gtdtxt-auto-mode-only-canonical-collection-filenames ()
  (dolist (name gtdtxt--collection-text-files)
    (with-temp-buffer
      (setq buffer-file-name (concat "/tmp/collection/" name))
      (set-auto-mode)
      (should (eq major-mode 'gtdtxt-mode))))
  (dolist (name '("my-todo.txt" "TODO.TXT" "CONTEXTS.TXT" "my-contexts.txt" "shopping.txt"))
    (with-temp-buffer
      (setq buffer-file-name (concat "/tmp/collection/" name))
      (set-auto-mode)
      (should-not (eq major-mode 'gtdtxt-mode))
      (gtdtxt-mode)
      (should (eq major-mode 'gtdtxt-mode)))))
