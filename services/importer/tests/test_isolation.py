import os
import sys
from concurrent.futures.process import BrokenProcessPool

import pytest

from hireling_importer.isolation import MEMORY_LIMIT, run_isolated


def test_a_parser_that_dies_takes_only_itself() -> None:
    with pytest.raises(BrokenProcessPool):
        run_isolated(os._exit, 1)
    assert run_isolated(len, "still here") == 10


@pytest.mark.skipif(sys.platform != "linux", reason="memory limits need Linux")
def test_an_absurd_allocation_fails_inside_the_child(monkeypatch) -> None:
    monkeypatch.setenv(MEMORY_LIMIT, str(512 * 1024 * 1024))
    with pytest.raises(MemoryError):
        run_isolated(bytearray, 4 * 1024 * 1024 * 1024)
