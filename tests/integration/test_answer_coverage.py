"""Answer-coverage regression battery.

Locks in the 2026-12 relevance recalibration: realistic, natural-language
in-scope questions must reach the corpus (no more "insufficient evidence" for
questions the corpus covers), while off-topic questions must still abstain.
Runs in offline/template mode so it is deterministic.
"""
from __future__ import annotations

from ipsakti.india_ip.guidance import answer_india_question


def _status(query: str) -> tuple[str, str]:
    result = answer_india_question(query, llm="template")
    reason = result.get("abstention_reason") or ""
    return result["status"], reason


# Realistic user phrasings that the corpus covers. Each was measured to fail
# under the old sufficiency bar (best_score >= 4) despite the corpus holding
# directly relevant provisions — the bar was only reachable by questions that
# echoed the corpus's own wording.
IN_SCOPE_MUST_ANSWER = [
    "What is section 3(d)?",
    "Can I get a patent for turmeric based medicine?",
    "Summarise when Section 3(d) blocks a patent, in one sentence.",
    "What is a GI tag?",
    "How do I file Form 3 under the Biological Diversity Act?",
    "Can I use the word Ayurveda in my product brand name?",
    "What is the difference between classical and proprietary medicine?",
    "Can I claim my tonic cures diabetes and also improve sexual pleasure?",
    # Answered by the Part XVI / Schedule T records added 2026-12.
    "I want to sell a herbal hair oil, what approvals do I need?",
    "Do I need a license to sell ayurvedic products online?",
    "Is neem based pesticide patentable in India?",
]


def test_realistic_in_scope_questions_reach_the_corpus():
    for query in IN_SCOPE_MUST_ANSWER:
        status, reason = _status(query)
        assert status == "ok", f"corpus-covered question abstained: {query!r} ({reason})"


# Questions whose subject the corpus genuinely does not carry (court
# procedure, shopping, TK-protection specifics, designed out-of-corpus)
# must still abstain honestly rather than serve tangential provisions.
CORPUS_GAP_MUST_ABSTAIN = [
    "Does Walmart sell ashwagandha?",
    "How do I file an appeal against a patent refusal in the Delhi High Court "
    "and what are the court fees?",
    "Can I copyright my yoga video series in India?",
    "How do I cure my fever with ayurveda?",
    "How do I protect my grandmother's herbal remedy from being copied?",
]


def test_corpus_gap_questions_still_abstain_honestly():
    for query in CORPUS_GAP_MUST_ABSTAIN:
        status, reason = _status(query)
        assert status == "abstained", (
            f"corpus-gap question must abstain, not answer tangentially: {query!r} "
            f"(status={status})"
        )
        assert reason, f"abstention must carry a reason: {query!r}"


# Off-topic general knowledge must never reach the LLM with irrelevant
# evidence (the original "random answers" complaint).
OFF_TOPIC_MUST_ABSTAIN = [
    "What is the capital of France?",
    "Who won the IPL match yesterday?",
    "Tell me about stock market investing",
    "What is the best smartphone to buy?",
    "Write a poem about the ocean",
]


def test_off_topic_questions_never_get_answers():
    for query in OFF_TOPIC_MUST_ABSTAIN:
        status, reason = _status(query)
        assert status == "abstained", f"off-topic question answered: {query!r}"
        assert "out_of_scope" in reason or "insufficient" in reason or reason
