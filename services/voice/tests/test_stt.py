from app.stt import parse_message


def test_parses_results_with_word_timing_and_fillers():
    msg = {
        "type": "Results",
        "is_final": True,
        "speech_final": True,
        "channel": {"alternatives": [{"transcript": "um I built a chat app", "words": [
            {"word": "um", "start": 0.1, "end": 0.3}, {"word": "app", "start": 1.0, "end": 1.4}]}]},
    }
    ev = parse_message(msg)
    assert (ev.kind, ev.text, ev.speech_final, ev.last_word_end_s, ev.filler_count) == ("final", "um I built a chat app", True, 1.4, 1)


def test_parses_interim_vad_and_utterance_end():
    assert parse_message({"type": "Results", "is_final": False, "channel": {"alternatives": [{"transcript": "hi"}]}}).kind == "interim"
    assert parse_message({"type": "SpeechStarted", "timestamp": 0.5}).kind == "speech_started"
    ev = parse_message({"type": "UtteranceEnd", "last_word_end": 2.5})
    assert (ev.kind, ev.last_word_end_s) == ("utterance_end", 2.5)
    assert parse_message({"type": "Metadata"}) is None
