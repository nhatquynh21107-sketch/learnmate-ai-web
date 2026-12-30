from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

# FSRS-6 inspired parameters tuned for university exam prep (target retention = 0.90)
TARGET_RETENTION = 0.90
INIT_STABILITY = {1: 0.4, 2: 1.2, 3: 3.1, 4: 6.8}


@dataclass
class FSRSResult:
    stability: float
    difficulty: float
    reps: int
    lapses: int
    state: str
    interval_days: float
    due_at: datetime


def schedule_fsrs6(
    stability: float,
    difficulty: float,
    reps: int,
    lapses: int,
    rating: int,
    now: datetime | None = None,
) -> FSRSResult:
    """
    Compute next FSRS-6 review state for rating in {1: Again, 2: Hard, 3: Good, 4: Easy}.
    """
    now = now or datetime.now(timezone.utc)
    rating = max(1, min(4, int(rating)))

    if reps == 0:
        new_s = INIT_STABILITY[rating]
        new_d = max(1.0, min(10.0, 5.2 - (rating - 3) * 0.9))
        new_reps = 1 if rating > 1 else 0
        new_lapses = lapses + (1 if rating == 1 else 0)
        new_state = "relearning" if rating == 1 else ("learning" if rating == 2 else "review")
    else:
        # Update difficulty with mean reversion toward 5.0
        delta_d = -0.65 * (rating - 3)
        new_d = max(1.0, min(10.0, difficulty + delta_d + 0.08 * (5.0 - difficulty)))

        if rating == 1:
            # Lapse: sharply shrink stability
            new_s = max(0.3, round(stability * 0.35, 2))
            new_reps = reps
            new_lapses = lapses + 1
            new_state = "relearning"
        else:
            hard_factor = 0.82 if rating == 2 else 1.0
            easy_bonus = 1.32 if rating == 4 else 1.0
            growth = 1.0 + math.exp(0.18 * (11.0 - new_d)) * (stability ** -0.15) * hard_factor * easy_bonus
            new_s = min(180.0, round(max(0.5, stability * min(growth, 3.2)), 2))
            new_reps = reps + 1
            new_lapses = lapses
            new_state = "review"

    # Compute interval from stability & target retention
    if rating == 1:
        interval_days = 0.01  # ~15 minutes
        due_at = now + timedelta(minutes=15)
    else:
        factor = (TARGET_RETENTION ** (-1.0 / 0.5) - 1.0) / 9.0
        interval_days = round(max(0.5, new_s * (1.0 + factor)), 2)
        due_at = now + timedelta(days=interval_days)

    return FSRSResult(
        stability=round(new_s, 2),
        difficulty=round(new_d, 2),
        reps=new_reps,
        lapses=new_lapses,
        state=new_state,
        interval_days=interval_days,
        due_at=due_at,
    )


def preview_intervals(stability: float, difficulty: float, reps: int, lapses: int) -> dict[str, str]:
    out: dict[str, str] = {}
    for rating in (1, 2, 3, 4):
        res = schedule_fsrs6(stability, difficulty, reps, lapses, rating)
        if res.interval_days < 0.1:
            out[str(rating)] = "15 phút"
        elif res.interval_days < 1.0:
            out[str(rating)] = f"{int(round(res.interval_days * 24))} giờ"
        else:
            out[str(rating)] = f"{int(round(res.interval_days))} ngày"
    return out
