import unittest
from unittest.mock import Mock, call

from gtdtxt_syntax import FILES, PALETTE, _Highlighter, syntax_ranges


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

    def test_numeric_project_exception(self):
        self.assertEqual(spans("Call +30 210 1234567 +2027Plan +３０ @30 +302101234567"), [
            ("+2027Plan", "project"), ("+３０", "project"), ("@30", "context"),
        ])

    def test_file_specific_fields_and_plain_urls(self):
        self.assertEqual(spans("h:2 h:3 h:4 h:5 http://x.test https://x.test + @ due:"), [])
        self.assertEqual(spans("h:2\xa0h:3 h:4 h:5 h:05 h:6 h:4! H:3 parent:h8 +workshop @phone due:today", "horizons.txt"), [
            ("h:2", "h:2"), ("h:3", "h:3"), ("h:4", "h:4"), ("h:5", "h:5"),
            ("h:05", "metadata"), ("h:6", "metadata"), ("h:4!", "metadata"), ("H:3", "metadata"),
            ("parent:h8", "link"), ("+workshop", "project"), ("@phone", "context"), ("due:today", "due"),
        ])

    def test_horizon_indicators_follow_dark_mode_and_fall_back_to_metadata(self):
        palette = {
            "h:2": ((41, 63, 83), (197, 213, 228)), "h:3": ((54, 81, 105), (176, 198, 221)),
            "h:4": ((66, 95, 123), (151, 182, 211)), "h:5": ((77, 108, 137), (129, 165, 201)),
        }
        for horizon_start in (20, 0):
            with self.subTest(horizon_start=horizon_start):
                npp = Mock()
                npp.notepad.allocateIndicator.side_effect = [8, horizon_start]
                highlighter = _Highlighter(npp)
                self.assertEqual(npp.notepad.allocateIndicator.call_args_list, [call(len(PALETTE)), call(4)])
                pane = npp.editor1
                pane.getLineCount.return_value = 1
                pane.getTextLength.return_value = 3
                pane.positionFromLine.return_value = 0
                pane.positionRelative.side_effect = lambda start, offset: start + offset
                pane.getLine.return_value = "h:2"
                for dark in (False, True):
                    npp.notepad.isDarkModeEnabled.return_value = dark
                    pane.reset_mock()
                    highlighter.paint(pane, 1, "horizons.txt")
                    expected = palette if horizon_start else {}
                    self.assertEqual(pane.indicSetFore.call_args_list, [
                        call(highlighter.ids[role], colors[dark])
                        for role, colors in {**PALETTE, **expected}.items()
                    ])
                    indicator = highlighter.ids["h:2" if horizon_start else "metadata"]
                    self.assertEqual(pane.setIndicatorCurrent.call_args_list[-2], call(indicator))
                    pane.indicatorFillRange.assert_called_once_with(0, 3)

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
