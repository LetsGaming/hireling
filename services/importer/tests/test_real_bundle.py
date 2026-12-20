"""The definition that ships with the app, rebuilt from the openly licensed document.

Skipped where the file is not present.
"""

import pytest
from conftest import ROOT

from hireling_importer.bundle import build, write

PDF = ROOT / "docs/private/SRD_CC_v5.2.1.pdf"

pytestmark = pytest.mark.skipif(not PDF.is_file(), reason="needs the local SRD")


def test_the_committed_definition_is_what_the_choices_build() -> None:
    built = write(build(PDF, ROOT / "services/importer/bundled/srd-5-2-1.yaml"))
    committed = (ROOT / "apps/api/definitions/srd-5-2-1.json").read_text(encoding="utf-8")
    assert built == committed, "rebuild with: python -m hireling_importer.bundle <SRD_CC_v5.2.1.pdf>"
