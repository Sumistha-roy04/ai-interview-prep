from app.timing import WordTimings, estimate_word_timings, split_sentences


def test_timings_are_ordered_and_fit_the_duration():
    t = estimate_word_timings("Hi, I'm Maya. Tell me about yourself.", 3000)
    assert t.words[0] == "Hi,"
    assert len(t.words) == len(t.wtimes) == len(t.wdurations)
    assert t.wtimes == sorted(t.wtimes) and len(set(t.wtimes)) == len(t.wtimes)
    assert t.wtimes[-1] + t.wdurations[-1] <= 3000


def test_longer_words_get_more_time():
    t = estimate_word_timings("a extraordinary", 1000)
    assert t.wdurations[1] > t.wdurations[0]


def test_empty_text():
    assert estimate_word_timings("  ", 1000) == WordTimings()


def test_split_sentences():
    assert split_sentences("Hello there. How are you?  Fine!") == ["Hello there.", "How are you?", "Fine!"]


def test_extend_offsets_times():
    a = estimate_word_timings("one two", 1000)
    b = WordTimings()
    b.extend(a, 500)
    assert b.wtimes[0] == 500
