"""Interview plans made ahead of time by the web server, such as questions written from a resume.

The browser only ever holds the random plan id. The questions' private notes (what to verify, what a strong
answer covers) go from the web server to here and never through the browser.
"""

from __future__ import annotations

import secrets
import time
from collections.abc import Callable

from .question_bank import InterviewPlan

PLAN_TTL_S = 30 * 60
MAX_PLANS = 500


class PlanStore:
    """In memory: a plan only has to outlive the few seconds between pressing Join and connecting."""

    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self.clock = clock
        self._plans: dict[str, tuple[float, InterviewPlan]] = {}

    def put(self, plan: InterviewPlan) -> str:
        now = self.clock()
        self._plans = {k: v for k, v in self._plans.items() if v[0] > now}
        while len(self._plans) >= MAX_PLANS:
            self._plans.pop(next(iter(self._plans)))
        plan_id = secrets.token_urlsafe(24)
        self._plans[plan_id] = (now + PLAN_TTL_S, plan)
        return plan_id

    def get(self, plan_id: str) -> InterviewPlan | None:
        """Not removed on use, so a dropped connection can rejoin the same interview."""
        expires, plan = self._plans.get(plan_id, (0.0, None))
        return plan if plan and expires > self.clock() else None


plans = PlanStore()
