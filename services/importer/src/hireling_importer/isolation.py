"""Runs a parser in its own process.

A PDF can ask a parser for any amount of memory, in more ways than can be checked beforehand. In a
child with its own ceiling, such a file costs that child and fails that one request.
"""

import multiprocessing
import os
import threading
import time
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor

MEMORY_LIMIT = "HIRELING_IMPORTER_PARSE_MEMORY"
TIME_LIMIT = "HIRELING_IMPORTER_PARSE_SECONDS"
_DEFAULT_SECONDS = 900


def _limit() -> None:
    limit = os.environ.get(MEMORY_LIMIT)
    if limit:
        import resource  # Only exists on the platforms that can set the limit.

        # Data rather than address space: it counts what is really allocated.
        resource.setrlimit(resource.RLIMIT_DATA, (int(limit), int(limit)))


def run_isolated[T](function: Callable[..., T], *args: object, stop: threading.Event | None = None) -> T:
    """`function` must be a module level function, and its arguments and result picklable."""
    context = multiprocessing.get_context("spawn")
    pool = ProcessPoolExecutor(max_workers=1, mp_context=context, initializer=_limit)
    try:
        future = pool.submit(function, *args)
        deadline = time.monotonic() + int(os.environ.get(TIME_LIMIT) or _DEFAULT_SECONDS)
        while True:
            try:
                return future.result(0.2)
            except TimeoutError:
                # Finished since the poll began: its result, or its own error, is what counts.
                if future.done():
                    return future.result()
                if time.monotonic() > deadline or (stop and stop.is_set()):
                    raise
    except TimeoutError:
        # A pattern in a profile can match for ever, and shutting down would wait for it.
        for child in list(pool._processes.values()):
            child.kill()
        raise
    finally:
        pool.shutdown(cancel_futures=True)
