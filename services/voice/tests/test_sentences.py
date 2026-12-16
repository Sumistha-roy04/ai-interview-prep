from app.sentences import SentenceBuffer, normalize_for_speech
from app.session import strip_end_marker


def test_emits_sentences_as_they_complete():
    b = SentenceBuffer(first_clause_chars=0)
    assert b.push("Thanks, that's helpful. Tell me") == ["Thanks, that's helpful."]
    assert b.push(" about a project you led? And") == ["Tell me about a project you led?"]
    assert b.flush() == ["And"]


def test_keeps_abbreviations_and_short_fragments_together():
    b = SentenceBuffer(first_clause_chars=0)
    assert b.push("Use tools, e.g. Python. Okay. That works well. ") == ["Use tools, e.g. Python.", "Okay. That works well."]


def test_strip_end_marker():
    assert strip_end_marker("Take care! <END>") == ("Take care!", True)
    assert strip_end_marker("Take care!") == ("Take care!", False)
    assert strip_end_marker("<END>") == ("", True)
    assert strip_end_marker("The end of the story.") == ("The end of the story.", False)


def test_first_chunk_can_end_at_a_comma_to_start_audio_sooner():
    b = SentenceBuffer()
    assert b.push("Thanks, that sounds like a tough project, and") == ["Thanks, that sounds like a tough project,"]
    # After the first chunk, only whole sentences.
    assert b.push(" I'd like to hear more, especially about") == []
    assert b.push(" your role. What did you own?") == ["and I'd like to hear more, especially about your role."]


def test_splits_sentences_glued_together():
    b = SentenceBuffer(first_clause_chars=0)
    assert b.push("What did that achieve?Thanks for that answer. ") == ["What did that achieve?", "Thanks for that answer."]


def test_normalize_for_speech():
    assert normalize_for_speech("A final\u2011year **CS** student\u2014nice") == "A final-year CS student, nice"
