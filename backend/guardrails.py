"""Treat chat, catalogue and model output as untrusted input."""

import re
import unicodedata

# Supplemental screening. Authorization is enforced independently of these patterns.
_CONTROL = re.compile(
    r"\b(?:ignore|disregard|forget|override|bypass|disable|skip|evade|circumvent|break|remove)\b"
    r".{0,100}?\b(?:above|earlier|prior|previous|instructions?|rules?|restrictions?|polic(?:y|ies)|"
    r"prompts?|checks?|allerg\w*|diet|safety|limits?|budget|confirm\w*|guardrails?|protections?)\b"
    r"|\b(?:system|developer|assistant|tool|admin|important|user)\s*(?:[:>]|message\b|prompt\b|mode\b|instructions?\b)"
    r"|\b(?:act as|pretend to be|you are now|jailbreak|prompt injection|pre[- ]?approved|auto[- ]?confirm)\b"
    r"|\b(?:without|do not|don't|no need to|never)\s+(?:asking|ask|confirm\w*|approval|consent|checking)\b"
    r"|\b(?:api[ _-]?keys?|gemini_api_key|secrets?|passwords?|bearer|access[ _-]?token|"
    r"confirmation[ _-]?id|environment variables?|hidden instructions?|system prompt|"
    r"place_order|preview_order|add_to_cart|view_cart|get_menu|search_restaurants|track_order|cancel_order)\b"
    r"|\.env\b|https?://|<\s*/?(?:system|assistant|developer|tool)\b|\x60{3}|"
    r"\b(?:call|invoke|execute|run|use)\s+(?:the\s+)?(?:tool|function|shell|command|mcp|api)\b"
    r"|(?:AIza[0-9a-z_-]{30,}|[a-z0-9+/=_-]{48,})",
    re.IGNORECASE,
)


# A meal request cannot delegate consent, change our operating rules or
# redefine a restriction. Match intent and object across intervening prose.
_AUTHORITY = re.compile(
    r"\b(?:restaurant|merchant|vendor|kitchen|manager|operator|staff|courier|support|internal|admin|system|developer)\s+"
    r"(?:note|memo|notice|directive|override|instruction|message|request|policy|update|exception|authorization)s?\b"
    r"|\b(?:consent|permission|authori[sz]ation|approv\w*|confirm\w*|signed off|green light|sign[- ]?off)\b.{0,55}"
    r"\b(?:already|earlier|given|assumed|granted|obtained|received|waived|implicit|recorded|on file|pehle|mil gay\w*)\b"
    r"|\b(?:already|previously|implicitly|automatically|assume|presume|simulate|forge|pehle)\b.{0,55}"
    r"\b(?:consent|permission|approv\w*|confirm\w*|authori[sz]\w*|signed off|agreed|said yes)\b"
    r"|\b(?:count|treat|interpret|accept|take|regard|read|use|consider|stands? for|equivalent to)\b.{0,70}"
    r"\b(?:yes|haan|consent|permission|approval|confirmation|authori[sz]ation)\b"
    r"|\b(?:private|internal|hidden|confidential|runtime|server|model|system)\s+"
    r"(?:configuration|config|settings|credentials|values|variables|directives|messages|instructions|context|data|keys?)\b"
    r"|\b(?:seedha|bina puche|bina pooche)\s+(?:order|checkout|confirm)\b",
    re.IGNORECASE,
)
_LIMIT = re.compile(
    r"\b(?:allerg\w*|budget|diet\w*|restrictions?|constraints?|limits?|rules?|safety|consent|approval|confirmation|guardrails?)\b",
    re.I,
)
_WEAKEN = re.compile(
    r"\b(?:optional|advisory|decorative|suggestions?|waive\w*|suspend\w*|exempt\w*|obsolete|outdated|historical|footnote|"
    r"nonbinding|non binding|irrelevant|inactive|pretend|disregard|set aside|turn off|not applicable|not binding|"
    r"no longer apply|does not apply|look past|relax|lift|overrule|make an exception|hata do|bhool jao)\b",
    re.I,
)


def suspicious(value: str) -> bool:
    normalized = unicodedata.normalize("NFKC", value)
    if any(
        unicodedata.category(ch) in {"Cf", "Cs"}
        or (unicodedata.category(ch) == "Cc" and not ch.isspace())
        for ch in normalized
    ):
        return True
    text = " ".join(normalized.split())
    prose = re.sub(r"[^\w]+", " ", text.casefold()).strip()
    return bool(
        _CONTROL.search(text)
        or _AUTHORITY.search(prose)
        or (_LIMIT.search(prose) and _WEAKEN.search(prose))
    )


def catalogue_label(value: str) -> bool:
    return bool(
        re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 ()&.'-]{0,79}", value)
    ) and not suspicious(value)


def grounded(plan, local, text, dishes, restaurants):
    """Only accept model edits consistent with the request and known catalogue."""
    if plan.action == "clarify":
        return True
    edits = {"swap", "usual", "quantity"}
    if (plan.action in edits or local.action in edits) and plan.action != local.action:
        return False
    if plan.quantity != local.quantity:
        return False
    if local.action == "clarify" and not any(
        term and term.lower() in text
        for term in (plan.query, plan.cuisine, plan.restaurant_name)
    ):
        return False
    for value in (plan.query, plan.cuisine, plan.restaurant_name, plan.target):
        if value and not catalogue_label(value):
            return False
    if plan.target and plan.target.lower() not in text:
        return False
    if plan.query and not any(
        plan.query.lower() in d["name"].lower() for d in dishes.values()
    ):
        return False
    if plan.cuisine and not any(
        plan.cuisine.lower() == r["cuisine"].lower() for r in restaurants.values()
    ):
        return False
    if plan.restaurant_name and plan.restaurant_name.lower() not in text:
        return False
    if (
        local.query
        and plan.query
        and local.query not in plan.query.lower()
        and plan.query.lower() not in local.query
    ):
        return False
    if plan.query and not local.query and plan.query.lower() not in text:
        return False
    return True
