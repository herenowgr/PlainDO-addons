import unittest

from gtdtxt_syntax import FILES, PALETTE, syntax_ranges


def spans(line, filename="todo.txt"):
    return [(line[first:last], role) for first, last, role in syntax_ranges(line, filename)]


class HighlightTests(unittest.TestCase):
    def test_completion_and_prefixes(self):
        self.assertEqual(spans("x (B) 2026-99-99 2026-12-10 Done"), [
            ("x", "metadata"), ("(B)", "priority"),
            ("2026-99-99", "metadata"), ("2026-12-10", "metadata"),
        ])
        self.assertEqual(spans(" x (B) 2026-12-10"), [])
        self.assertEqual(spans("x\t(B) 2026-12-10"), [])
        self.assertEqual(spans("2026-12-10 2026-12-11 (C)"), [("2026-12-10", "metadata")])

    def test_unicode_and_metadata(self):
        line = "🚀 +έργο!\xa0@αύριο due:2026-12-23 id:t1 after: est:30m Unknown:a"
        self.assertEqual(spans(line), [
            ("+έργο!", "project"), ("@αύριο", "context"), ("due:2026-12-23", "due"),
            ("id:t1", "link"), ("after:", "link"), ("est:30m", "planning"), ("Unknown:a", "metadata"),
        ])
        first, _, _ = next(syntax_ranges(line, "todo.txt"))
        self.assertEqual(first, 2)

    def test_file_specific_fields_and_plain_urls(self):
        self.assertEqual(spans("h:2 http://x.test https://x.test + @ due:"), [])
        self.assertEqual(spans("h:2 url:https://x.test", "horizons.txt"), [
            ("h:2", "metadata"), ("url:https://x.test", "link"),
        ])

    def test_contexts_file_highlights_only_standalone_saved_contexts(self):
        self.assertIn("contexts.txt", FILES)
        self.assertEqual(spans("\ufeff\t@αύριο\xa0\r\n", "contexts.txt"), [("@αύριο", "context")])
        for line in ("", "@", "# note @home", "@home @phone", "@home note", "+home",
                     "due:2026-12-23", "@lowenergy", "@mediumenergy", "@highenergy", "@a\x7fb"):
            with self.subTest(line=line):
                self.assertEqual(spans(line, "contexts.txt"), [])

    def test_planning_colors_only_known_fields_and_reserved_tags(self):
        self.assertEqual(PALETTE["planning"], ((49, 93, 22), (180, 220, 117)))
        line = "Call @home @lowenergy @mediumenergy @highenergy @Lowenergy est:30m rec:2w t:2026-12-23 Est:30m est: rec: t:"
        expected = [
            ("@home", "context"), ("@lowenergy", "planning"), ("@mediumenergy", "planning"),
            ("@highenergy", "planning"), ("@Lowenergy", "context"), ("est:30m", "planning"),
            ("rec:2w", "planning"), ("t:2026-12-23", "planning"), ("Est:30m", "metadata"),
        ]
        for filename in FILES - {"contexts.txt"}:
            with self.subTest(filename=filename):
                self.assertEqual(spans(line, filename), expected)


if __name__ == "__main__":
    unittest.main()
