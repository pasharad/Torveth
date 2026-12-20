"""Offline LangGraph adapter. No provider, tool, or checkpoint I/O."""

from typing import TypedDict

from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context


class Check(TypedDict):
    expected: int
    actual: int
    verdict: str


class Summary(TypedDict):
    summary: str


class State(Check, Summary):
    pass


def summarize(check: Check) -> Summary:
    # Per-invocation fixtures avoid sharing the fake model's response cursor.
    response = f"Expected HTTP {check['expected']}, received {check['actual']}."
    model = FakeListChatModel(responses=[response])
    reply = model.invoke(f"Summarize HTTP {check['actual']} ({check['verdict']}).")
    if reply.content != response:
        raise ValueError("unexpected fixture output")
    return {"summary": reply.content}


def compile_triage():
    graph = StateGraph(State, input_schema=Check, output_schema=Summary)
    graph.add_node("summarize", summarize)
    graph.add_edge(START, "summarize")
    graph.add_edge("summarize", END)
    return graph.compile()


_triage = compile_triage()


def invoke(check: Check) -> Summary:
    with tracing_context(enabled=False):
        return _triage.invoke(check)
