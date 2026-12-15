"""Tests for the LLM provider failover chain (config + generation)."""
from __future__ import annotations

import pytest

from ipsakti.core import generation as generation_module
from ipsakti.core.config import Config, LLMProvider
from ipsakti.core.generation import LLMGenerator
from ipsakti.core.models import QueryRequest


def _providers() -> tuple:
    return (
        LLMProvider("primary", "https://primary.example/v1", "primary-model", "k1"),
        LLMProvider("fallback", "https://fallback.example/v1", "fallback-model", "k2"),
    )


def _request() -> QueryRequest:
    return QueryRequest(id="t", query="test question", jurisdiction="India", language="en")


def _evidence(n: int = 2):
    from ipsakti.core.corpus import Evidence
    return [
        Evidence(
            id=f"E{i}",
            jurisdiction="India",
            source_name="Test Source",
            source_type="statute",
            section="s. 1",
            title="Test Act",
            text=f"Excerpt text {i}",
            url="https://gov.example/doc",
            effective_date=None,
        )
        for i in range(1, n + 1)
    ]


def test_config_without_chain_uses_primary_fields(monkeypatch):
    gen = LLMGenerator(Config(llm_api_key="k"))
    assert gen.config.llm_providers == ()
    # Transport must fall back to llm_base_url/llm_model/llm_api_key.
    captured = {}

    def fake_post(url, payload, api_key, timeout):
        captured.update(url=url, model=payload["model"], key=api_key)
        return {"choices": [{"message": {"content": "[E1] ok"}}]}

    monkeypatch.setattr(generation_module, "_post_json", fake_post)
    result = gen.generate(_request(), _evidence())
    assert result.insufficient is False
    assert captured["url"] == "https://api.openai.com/v1/chat/completions"
    assert captured["model"] == "gpt-4o-mini"
    assert captured["key"] == "k"


def test_failover_to_next_provider_on_transport_failure(monkeypatch):
    gen = LLMGenerator(Config(llm_api_key="k", llm_providers=_providers()))
    calls = []

    def fake_post(url, payload, api_key, timeout):
        calls.append(url)
        if "primary.example" in url:
            raise ConnectionError("primary down")
        return {"choices": [{"message": {"content": "[E1] fallback answer"}}]}

    monkeypatch.setattr(generation_module, "_post_json", fake_post)
    result = gen.generate(_request(), _evidence())
    assert result.insufficient is False
    assert result.text == "[E1] fallback answer"
    assert len(calls) == 2
    assert "primary.example" in calls[0] and "fallback.example" in calls[1]


def test_all_providers_failing_abstains_never_crashes(monkeypatch):
    gen = LLMGenerator(Config(llm_api_key="k", llm_providers=_providers()))
    calls = []

    def fake_post(url, payload, api_key, timeout):
        calls.append(url)
        raise ConnectionError("down")

    monkeypatch.setattr(generation_module, "_post_json", fake_post)
    result = gen.generate(_request(), _evidence())
    assert result.insufficient is True
    assert len(calls) == 2  # both providers attempted


def test_each_provider_uses_its_own_model_and_key(monkeypatch):
    gen = LLMGenerator(Config(llm_api_key="k", llm_providers=_providers()))
    seen = []

    def fake_post(url, payload, api_key, timeout):
        seen.append((url, payload["model"], api_key))
        raise ConnectionError("down")

    monkeypatch.setattr(generation_module, "_post_json", fake_post)
    gen.generate(_request(), _evidence())
    assert seen[0] == ("https://primary.example/v1/chat/completions", "primary-model", "k1")
    assert seen[1] == ("https://fallback.example/v1/chat/completions", "fallback-model", "k2")


def test_load_config_builds_deduplicated_chain(monkeypatch, tmp_path):
    """The chain contains the primary once, then other configured providers."""
    import importlib
    from ipsakti.core import config as config_module

    for var in ("LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL", "OPENAI_API_KEY",
                "GROQ_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY",
                "EXPLABS_API_KEY", "FREEPI_API_KEY", "FREE_API"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("EXPLABS_API_KEY", "xpl_k")
    monkeypatch.setenv("FREEPI_API_KEY", "ak_k")
    monkeypatch.setenv("GROQ_API_KEY", "gsk_k")
    monkeypatch.delenv("LLM_MODEL", raising=False)
    monkeypatch.setattr(config_module, "_config", None)

    cfg = config_module.load_config()
    # Primary: EXPLABS preset wins.
    assert cfg.llm_base_url == "https://api.experientiallabs.ai/v1"
    names = [p.name for p in cfg.llm_providers]
    assert names[0] == "primary"
    assert names.count("primary") == 1
    assert "freepi" in names and "groq" in names
    # EXPLABS is the primary → not repeated as a fallback.
    assert names.count("experientiallabs") == 0
    # Freepi fallback carries its preset endpoint and model.
    freepi = next(p for p in cfg.llm_providers if p.name == "freepi")
    assert freepi.base_url == "https://inference.freepi.ai/v1"
    assert freepi.model == "deepseek-v4.1-flash"
    assert freepi.api_key == "ak_k"


def test_explicit_freepi_base_url_uses_freepi_key_not_openai(monkeypatch):
    """Pointing LLM_BASE_URL at Freepi must bind the Freepi key to the primary,
    even when other provider keys (e.g. OPENAI_API_KEY) are also present —
    an OpenAI key would 401 against inference.freepi.ai."""
    from ipsakti.core import config as config_module

    for var in ("LLM_API_KEY", "LLM_MODEL", "GROQ_API_KEY", "GEMINI_API_KEY",
                "OPENROUTER_API_KEY", "EXPLABS_API_KEY", "FREE_API"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "sk_openai_key")
    monkeypatch.setenv("FREEPI_API_KEY", "ak_freepi_key")
    monkeypatch.setenv("LLM_BASE_URL", "https://inference.freepi.ai/v1")
    monkeypatch.setattr(config_module, "_config", None)
    try:
        cfg = config_module.load_config()
        assert cfg.llm_base_url == "https://inference.freepi.ai/v1"
        assert cfg.llm_api_key == "ak_freepi_key"
        primary = cfg.llm_providers[0]
        assert primary.api_key == "ak_freepi_key"
        assert primary.model == "deepseek-v4.1-flash"  # default model for freepi
    finally:
        monkeypatch.setattr(config_module, "_config", None)


def test_freepi_key_alone_is_a_working_primary(monkeypatch):
    from ipsakti.core import config as config_module

    for var in ("LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL", "OPENAI_API_KEY",
                "GROQ_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY",
                "EXPLABS_API_KEY", "FREE_API"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("FREEPI_API_KEY", "ak_k")
    monkeypatch.setattr(config_module, "_config", None)
    try:
        cfg = config_module.load_config()
        assert cfg.llm_base_url == "https://inference.freepi.ai/v1"
        assert cfg.llm_model == "deepseek-v4.1-flash"
        assert cfg.llm_api_key == "ak_k"
        assert cfg.generator_mode == "llm"
    finally:
        monkeypatch.setattr(config_module, "_config", None)
