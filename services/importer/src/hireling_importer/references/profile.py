"""The profile of a reference document: a setting book or a short document of rule variants."""

from typing import Literal

from pydantic import Field, model_validator

from ..adventures.profile import BookProfile
from ..profile import PageRange


class ReferenceProfile(BookProfile):
    kind: Literal["setting", "variant"] = Field(
        description="A setting book is read by the GM alone; the sections of a variant are rules for all."
    )
    pages: list[PageRange] = Field(min_length=1, description="PDF pages that are read.")
    max_pages: int | None = Field(None, ge=1, description="A longer file is not the document meant.")
    tables: bool = Field(False, description="Grids are read cell by cell.")

    @model_validator(mode="after")
    def _a_variant_is_short(self) -> "ReferenceProfile":
        # Its sections are shown to players, so a whole book given by mistake must be refused.
        if self.kind == "variant" and self.max_pages is None:
            raise ValueError("a variant profile needs max_pages")
        if any(last < first for first, last in self.pages):
            raise ValueError("pages: a range is backwards")
        return self
