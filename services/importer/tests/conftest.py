from pathlib import Path

import pytest

from hireling_importer.pdf import open_pdf
from hireling_importer.profile import load_profile

ROOT = Path(__file__).resolve().parents[3]
BOOK = ROOT / "fixtures/synthetic/rules-book.pdf"


@pytest.fixture(scope="session")
def book():
    return open_pdf(BOOK)


@pytest.fixture(scope="session")
def profile():
    return load_profile("synthetic")
