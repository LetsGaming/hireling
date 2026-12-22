from conftest import BOOK

from hireling_importer.draft import build_draft
from hireling_importer.markdown import entry_markdown, plain_markdown
from hireling_importer.segment import Entry
from hireling_importer.tables import Table


def entry(**of) -> Entry:
    return Entry(id="e", title="E", chapter=1, audience="player", page=1, page_end=1, level=2, **of)


def test_paragraphs_lists_and_steps_become_blocks() -> None:
    text = plain_markdown("First.\nSecond.\n- One\n- Two\nThen.\n1.\tRoll\n2.\tAdd")
    assert text == "First.\n\nSecond.\n\n- One\n- Two\n\nThen.\n\n1.\tRoll\n2.\tAdd"


def test_a_label_at_the_start_of_a_line_is_bold() -> None:
    assert (
        plain_markdown("Effect: Allies gain.\n- Range (long): 8")
        == "**Effect:** Allies gain.\n\n- **Range (long):** 8"
    )
    assert plain_markdown("At 3:00 it ends.") == "At 3:00 it ends."
    assert plain_markdown("the rest: nothing") == "the rest: nothing"


def test_book_text_is_never_read_as_marks() -> None:
    assert (
        plain_markdown("# 1 of *all* a_b _x_ `y` &amp;") == "\\# 1 of \\*all\\* a_b \\_x\\_ \\`y\\` \\&amp;"
    )
    assert (
        plain_markdown("> quoted\n+ plus\n---\n1990. A year")
        == "\\> quoted\n\n\\+ plus\n\n\\---\n\n1990\\. A year"
    )


def test_tables_and_boxed_text_follow_the_paragraphs() -> None:
    table = Table(1, (0, 0, 1, 1), "Arms", ("Name", "Harm"), ({"Name": "A|B", "Harm": "2"},), ("A note.",))
    found = entry_markdown(entry(paragraphs=["Words."], tables=[table], sidebars=["In a box.\n- Too"]))
    assert found == (
        "Words.\n\n**Arms**\n\n| Name | Harm |\n| --- | --- |\n| A\\|B | 2 |\n\nA note.\n\nIn a box.\n\n- Too"
    )


def test_a_line_that_starts_in_lowercase_ends_the_sentence_before_it() -> None:
    text = plain_markdown("- Your character\nbelongs to it.\nWe will easily out-\nrun them.")
    assert text == "- Your character belongs to it.\n\nWe will easily out-run them."
    assert plain_markdown("Rolls\nd66 each\na) one") == "Rolls\n\nd66 each\n\na) one"


def test_a_column_empty_in_every_row_is_left_out() -> None:
    rows = ({"Name": "Sling", "Skills": ""}, {"Name": "Bola"})
    table = Table(1, (0, 0, 1, 1), None, ("Name", "Skills"), rows)
    assert entry_markdown(entry(tables=[table])) == "| Name |\n| --- |\n| Sling |\n| Bola |"


def test_the_draft_holds_markdown_and_summaries_stay_plain(profile) -> None:
    records = {r["title"]: r for r in build_draft(BOOK, profile).definition["ruleEntries"]}
    assert records["Close Weapons"]["text"].startswith("**HAND ARMS**\n\n| NAME | HARM |")
    vow = records["Lamplight Vow (30 Xp)"]
    assert vow["text"].startswith("**Keyword:** WARDEN\n\n**Effect:** Allies")
    assert not any("**" in r["summary"] or "|" in r["summary"] for r in records.values())


def test_a_sentence_goes_on_past_a_card_printed_between_two_columns():
    cut = "The wardens take in those who came back from the dark. When the time is right, the"
    text = "\n".join(
        [
            cut,
            "Cost 58",
            "Listen 2, Hooking 1",
            "Vow (p.12), Keys (p.14)",
            "most patient among them learn the keys.",
        ]
    )
    assert plain_markdown(text).split("\n\n") == [
        f"{cut} most patient among them learn the keys.",
        "Cost 58",
        "Listen 2, Hooking 1",
        "Vow (p.12), Keys (p.14)",
    ]


def test_a_continuation_stays_with_the_line_before_it_where_no_sentence_was_cut():
    assert plain_markdown("Short label\nand its second half.") == "Short label and its second half."
    assert (
        plain_markdown("A finished sentence.\nand a stray start.")
        == "A finished sentence. and a stray start."
    )
