import subprocess
import sys

from conftest import BOOK

from hireling_importer.pdf import spans

PIPELINE = """
import sys
from hireling_importer.glossary import build_glossary
from hireling_importer.pdf import open_pdf
from hireling_importer.profile import load_profile
from hireling_importer.segment import segment

book, profile = open_pdf(sys.argv[1]), load_profile("synthetic")
assert segment(book, profile)
assert build_glossary(book, profile)
print(",".join(name for name in sys.modules if name.startswith("onnxruntime")))
"""


def test_the_whole_pipeline_loads_no_model() -> None:
    result = subprocess.run(
        [sys.executable, "-c", PIPELINE, str(BOOK)], capture_output=True, text=True, check=True
    )
    assert result.stdout.strip() == ""


def test_a_page_dumps_as_positioned_spans(book) -> None:
    found = list(spans(book, 1))
    heading = next(span for span in found if span.text == "DAZE")
    assert (heading.font, round(heading.size), heading.page) == ("Helvetica-Bold", 22, 1)
    x0, y0, x1, y1 = heading.bbox
    assert x0 < x1 and y0 < 60 < y1
