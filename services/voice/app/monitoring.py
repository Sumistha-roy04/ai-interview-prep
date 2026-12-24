"""Optional error reports to Sentry: off until SENTRY_DSN is set.

What people say, write or upload must never leave in an error report, so only the error itself and the lines of code
it went through are sent: no variables, request bodies, headers, addresses, or log lines leading up to it.
"""

from __future__ import annotations

import sentry_sdk

from .config import settings

COLLECT = {
    "user_info": False,
    "cookies": {"mode": "off"},
    "http_headers": {"request": {"mode": "off"}},
    "http_bodies": [],
    "url_query_params": {"mode": "off"},  # an interview's plan id is one
    "gen_ai": {"inputs": False, "outputs": False},
    "database_query_data": False,
    "queues": False,
    "stack_frame_variables": False,
}


def options(dsn: str) -> dict:
    return {
        "dsn": dsn,
        "data_collection": COLLECT,
        "max_breadcrumbs": 0,  # log lines can quote the interview
        "max_request_body_size": "never",
        "traces_sample_rate": None,
        "auto_session_tracking": False,
    }


def start_monitoring() -> None:
    if settings.sentry_dsn:
        sentry_sdk.init(**options(settings.sentry_dsn))
