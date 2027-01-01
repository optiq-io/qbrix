"""the controls a cycle starts with, beyond its options and engine.

set chances: each option is drawn with the chance someone set, until a time or
a number of decisions, and then the engine decides. they are kept on the cycle,
so they end with it.
"""

from __future__ import annotations

import math
from datetime import datetime
from datetime import timedelta
from datetime import timezone
from typing import Any
from typing import Literal
from typing import Optional

from pydantic import AwareDatetime
from pydantic import BaseModel
from pydantic import ConfigDict
from pydantic import Field
from pydantic import ValidationError
from pydantic import model_validator

from qbrixstore.postgres.models import Cycle

from proxysvc.core.error import LoopInvalidError

CHANCES_ENDED = "cycle.chances_ended"
SET_CHANCES = "set_chances"

MAX_DAYS = 3650
MAX_DECISIONS = 1_000_000_000_000

EndedBy = Literal["time", "decisions", "cycle"]


class ChancesInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    options: dict[str, float] = Field(
        description="Each option's chance by its key, in percent. Every option "
        "of the new cycle is named, and they add up to 100."
    )
    days: Optional[int] = Field(
        default=None,
        ge=1,
        le=MAX_DAYS,
        description="How many days they last: full 24-hour periods from when "
        "the change applies.",
    )
    until: Optional[AwareDatetime] = Field(
        default=None,
        description='When they end, with a time zone, such as "2027-01-20T18:00:00+03:00".',
    )
    decisions: Optional[int] = Field(
        default=None,
        ge=1,
        le=MAX_DECISIONS,
        description="How many decisions they last. The end comes within about "
        "a minute of the count.",
    )

    @model_validator(mode="after")
    def _one_end(self) -> ChancesInput:
        given = [e for e in (self.days, self.until, self.decisions) if e is not None]
        if len(given) != 1:
            raise ValueError("give exactly one of days, until or decisions")
        return self


def _problem(error: dict[str, Any]) -> str:
    message = error["msg"].removeprefix("Value error, ")
    where = ".".join(["chances", *(str(part) for part in error["loc"])])
    return f"{where}: {message}"


def plan_controls(raw: dict[str, Any], keys: list[str], now: datetime) -> dict:
    """the controls to keep on a cycle whose options are keys, as asked, with
    the end time resolved."""
    try:
        asked = ChancesInput.model_validate(raw)
    except ValidationError as e:
        raise LoopInvalidError("; ".join(_problem(error) for error in e.errors()))
    missing = [key for key in keys if key not in asked.options]
    unknown = [key for key in asked.options if key not in keys]
    if missing or unknown:
        problems = [f"{', '.join(missing)} missing"] if missing else []
        if unknown:
            problems.append(f"{', '.join(unknown)} not an option")
        raise LoopInvalidError(
            f"chances name every option of the new cycle ({', '.join(keys)}): "
            f"{'; '.join(problems)}"
        )
    values = asked.options.values()
    if not all(math.isfinite(v) and 0 <= v <= 100 for v in values):
        raise LoopInvalidError("each chance is a percent from 0 to 100")
    total = math.fsum(values)
    if not math.isclose(total, 100, abs_tol=1e-6):
        raise LoopInvalidError(f"chances add up to 100, got {total:g}")
    if asked.days is not None:
        until = now + timedelta(days=asked.days)
    else:
        until = asked.until
    if until is not None and until <= now:
        raise LoopInvalidError("chances.until must be in the future")
    return {
        "chances": {
            "options": {key: asked.options[key] for key in keys},
            "days": asked.days,
            "until": (
                until.astimezone(timezone.utc).isoformat()
                if until is not None
                else None
            ),
            "decisions": asked.decisions,
            "ended_at": None,
            "ended_by": None,
        }
    }


def running_chances(cycle: Cycle) -> dict | None:
    chances = (cycle.controls or {}).get("chances")
    if chances is None or chances["ended_at"] is not None:
        return None
    return chances


def until_of(chances: dict) -> datetime | None:
    return datetime.fromisoformat(chances["until"]) if chances["until"] else None


def due(chances: dict, now: datetime, decisions: int) -> EndedBy | None:
    until = until_of(chances)
    if until is not None and until <= now:
        return "time"
    if chances["decisions"] is not None and decisions >= chances["decisions"]:
        return "decisions"
    return None


def end_controls(cycle: Cycle, ended_by: EndedBy, now: datetime) -> None:
    """close whatever the cycle still had to end. a time already passed is
    when it ended, whoever notices."""
    chances = running_chances(cycle)
    if chances is not None:
        until = until_of(chances)
        if until is not None and until <= now:
            ended_by, now = "time", until
        cycle.controls = {
            **cycle.controls,
            "chances": {**chances, "ended_at": now.isoformat(), "ended_by": ended_by},
        }
    cycle.controls_open = False


def public_controls(controls: dict | None) -> dict | None:
    """the controls as reads show them, without the id of the change that asked."""
    if controls is None:
        return None
    public = {name: part for name, part in controls.items() if name != "change_id"}
    chances = public.get("chances")
    if chances is not None:
        public["chances"] = {**chances, "split": _split(chances)}
    return public


def _split(chances: dict) -> str:
    return "/".join(f"{value:g}" for value in chances["options"].values())


def _moment(iso: str) -> str:
    at = datetime.fromisoformat(iso)
    # short enough for a chip: the year shows only when it isn't this one
    year = f" {at.year}" if at.year != datetime.now(timezone.utc).year else ""
    return f"{at.day} {at:%b}{year} {at:%H:%M} UTC"


def _span(chances: dict, asked: bool) -> str:
    """how long they last. a change still waiting counts its days from when it
    is approved, so it says the days rather than a date."""
    if chances["decisions"] is not None:
        return f"for {chances['decisions']:,} decisions"
    if asked and chances["days"] is not None:
        return f"for {chances['days']} day{'s' if chances['days'] != 1 else ''}"
    return f"until {_moment(chances['until'])}"


def chances_split(chances: dict, *, asked: bool = False) -> str:
    """such as 70/20/10 until 20 Jan 18:00 UTC."""
    return f"{_split(chances)} {_span(chances, asked)}"


def chances_by_option(chances: dict, *, asked: bool = False) -> str:
    each = ", ".join(f"{key} {value:g}%" for key, value in chances["options"].items())
    return f"{each} {_span(chances, asked)}"
