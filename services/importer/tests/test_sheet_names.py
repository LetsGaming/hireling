from hireling_importer.sheets.names import match

KNOWN = [
    ("lamplight-vow", "Lamplight Vow"),
    ("second-wind", "Second Wind"),
    ("billhook", "Billhook"),
    ("hand-crossbow", "Hand Crossbow"),
    ("tin-lantern", "Tin Lantern"),
    ("lamp-mk-ii", "Lamp Mk II"),
]


def test_case_punctuation_quantity_and_notes_do_not_matter() -> None:
    for name in ("LAMPLIGHT VOW", "Lamplight  Vow.", "Lamplight Vow (once)", "3 x Lamplight Vow"):
        result = match(name, KNOWN)
        assert (result.id, result.confidence) == ("lamplight-vow", 1.0)


def test_a_small_spelling_difference_is_linked_with_its_confidence() -> None:
    result = match("Hand crosbow", KNOWN)
    assert result.id == "hand-crossbow"
    assert 0.88 <= result.confidence < 1.0


def test_a_near_name_stays_free_text_with_suggestions() -> None:
    result = match("Tin lantern of the Seventh Stair", KNOWN)
    assert result.id is None
    assert [s.id for s in result.suggestions][0] == "tin-lantern"
    assert len(result.suggestions) <= 3


def test_a_different_mark_number_is_never_linked_by_itself() -> None:
    result = match("Lamp Mk III", KNOWN)
    assert result.id is None
    assert result.suggestions[0].id == "lamp-mk-ii"


def test_nothing_alike_gives_no_suggestion() -> None:
    result = match("Zyx", KNOWN)
    assert (result.id, result.suggestions) == (None, [])


def test_a_count_before_the_name_does_not_matter() -> None:
    assert match("2 Tin Lantern", KNOWN).id == "tin-lantern"


def test_words_the_sheet_prints_before_a_name_are_passed_over() -> None:
    assert match("A copy of the Billhook", KNOWN, ("Trick:", "A copy of the")).id == "billhook"
    assert match("Trick: Second Wind", KNOWN, ("Trick:",)).id == "second-wind"
    assert match("Trick: Second Wind", KNOWN).id is None


def test_a_name_that_only_shares_some_letters_gives_no_suggestion() -> None:
    for name in ("Blanket", "Grooming Kit"):
        result = match(name, KNOWN)
        assert (result.id, result.suggestions) == (None, []), name
