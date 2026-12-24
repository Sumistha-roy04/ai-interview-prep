import sentry_sdk
from sentry_sdk.transport import Transport

from app.monitoring import options


def test_an_error_report_holds_nothing_personal():
    sent = []

    class Kept(Transport):  # keeps reports instead of sending them
        def capture_envelope(self, envelope):
            sent.append(envelope.get_event())

    client = sentry_sdk.Client(**options("https://key@sentry.invalid/1"), transport=Kept)
    phone = "56789"[::-1]  # reports include variables unless told not to, and always a few lines of the source
    with sentry_sdk.new_scope() as scope:
        scope.set_client(client)
        sentry_sdk.add_breadcrumb(message=f"read {phone}")
        try:
            raise ValueError("broken")
        except ValueError:
            sentry_sdk.capture_exception()
    client.flush()
    assert len(sent) == 1
    body = repr(sent[0])
    assert "broken" in body
    assert "98765" not in body
