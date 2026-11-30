import json
import os
import tempfile
import unittest

from humanlang import livehost
from humanlang.livepage import live_to_html

PROG = '''set total to 0
show a page titled "Adder"
    put an input called amount
    put a button "Add"
    put a text "Total: {total}"
when the button "Add" is clicked
    change total to total + the number in amount
'''


def click(values):
    return json.loads(livehost.event(json.dumps({"type": "click", "name": "", "text": "Add", "values": values})))


CALC = os.path.join(os.path.dirname(__file__), "..", "examples", "page_scientific_calculator.hum")


def press(*keys):
    out = None
    for k in keys:
        out = json.loads(livehost.event(json.dumps({"type": "click", "name": "", "text": k, "values": {}})))
    return out


class ScientificCalculatorTests(unittest.TestCase):
    """The Playground's calculator example really calculates: it is checked button by button."""

    def setUp(self):
        with open(CALC, encoding="utf-8") as f:
            r = json.loads(livehost.start(f.read()))
        self.assertTrue(r["live"], r)
        self.assertNotIn("error", r, r)

    def shows(self, answer, *keys):
        press("AC")
        self.assertIn(">%s<" % answer, press(*keys)["html"], keys)

    def test_basic_sums_and_the_order_of_maths(self):
        self.shows("14", "2", "+", "3", "×", "4", "=")
        self.shows("0.3", "0", ".", "1", "+", "0", ".", "2", "=")
        self.shows("14", "2", "(", "3", "+", "4", ")", "=")

    def test_scientific_buttons(self):
        self.shows("0.5", "sin", "3", "0", ")", "=")
        self.shows("12", "√", "1", "4", "4", ")", "=")
        self.shows("1024", "2", "^", "1", "0", "=")
        self.shows("120", "5", "!", "=")
        self.shows("2", "log", "1", "0", "0", ")", "=")
        self.shows("49", "7", "x²", "=")

    def test_long_digits_stay_inside_the_screen(self):
        press("AC")
        html = press(*["8"] * 30)["html"]
        self.assertIn(">…" + "8" * 16 + "<", html)
        self.assertNotIn("8" * 17, html)

    def test_big_answers_are_written_the_short_way(self):
        self.shows("5.99999e+20", *"99999999966666666666", "×", "6", "=")
        self.shows("33.33333333", "1", "0", "0", "÷", "3", "=")

    def test_continuing_with_the_answer_and_ans(self):
        self.shows("82", "9", "×", "9", "=", "+", "1", "=")
        self.shows("50", "6", "×", "7", "=", "AC", "Ans", "+", "8", "=")

    def test_a_mistake_is_explained_not_crashed(self):
        press("AC")
        self.assertIn("divide by zero", press("1", "÷", "0", "=")["html"])
        self.assertIn(">0<", press("AC")["html"])


class LiveTests(unittest.TestCase):
    def test_click_updates_page(self):
        r = json.loads(livehost.start(PROG))
        self.assertTrue(r["live"])
        self.assertIn("Total: 0", r["page"])
        self.assertIn("Total: 5", click({"amount": "5"})["html"])
        self.assertIn("Total: 7.5", click({"amount": "2.5"})["html"])

    def test_not_a_number_is_a_friendly_error(self):
        livehost.start(PROG)
        self.assertIn("not a number", click({"amount": "x"})["error"])

    def test_unknown_input(self):
        livehost.start(PROG.replace("the number in amount", "the number in nothere"))
        self.assertIn("no input called", click({})["error"])

    def test_plain_page_is_not_live(self):
        r = json.loads(livehost.start('show a page\n    put a text "hi"'))
        self.assertFalse(r["live"])

    def test_standalone_page_has_boot(self):
        from humanlang.interpreter import Interpreter
        i = Interpreter(out=lambda t: None)
        i.run(PROG)
        html = live_to_html(i.designs[-1], i.live_keys(), PROG)
        self.assertIn("humanlang.livehost", html)
        self.assertIn('"click": ["Add"]', html)


if __name__ == "__main__":
    unittest.main()
