# src/tron/research_mcp.py
"""MCP server for web research tools.

Provides web_search and web_fetch capabilities for the brain daemon,
allowing it to search the web and fetch/convert web pages to text.

The ResearchTools class implements business logic separately from
the MCP transport layer. Tests call ResearchTools methods directly;
the FastMCP server wraps them for the brain's Claude Agent SDK session.
"""

from __future__ import annotations

import logging

import html2text
import requests
from duckduckgo_search import DDGS

logger = logging.getLogger("tron.research_mcp")

MAX_CONTENT_LENGTH = 10000


class ResearchTools:
    """Business logic for research MCP tools.

    All methods are synchronous and return structured data.
    Errors are caught and returned as {error: "message"} dicts.
    """

    def web_search(self, query: str, max_results: int = 5) -> list[dict] | dict:
        """Search the web using DuckDuckGo.

        Args:
            query: Search query string.
            max_results: Maximum number of results to return. Defaults to 5.

        Returns:
            List of dicts with {title, url, snippet} keys, or
            {error: "message"} dict on failure.
        """
        try:
            ddgs = DDGS()
            raw_results = ddgs.text(query, max_results=max_results)
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("href", ""),
                    "snippet": r.get("body", ""),
                }
                for r in raw_results
            ]
        except Exception as e:
            logger.error(f"Search failed for query '{query}': {e}")
            return {"error": str(e)}

    def web_fetch(self, url: str, prompt: str = "") -> str | dict:
        """Fetch a URL and convert its HTML to plain text.

        Args:
            url: The URL to fetch.
            prompt: Optional prompt describing what to extract (for context).

        Returns:
            Plain text content (truncated to 10K chars), or
            {error: "message"} dict on failure.
        """
        try:
            response = requests.get(url, timeout=30)
            response.raise_for_status()

            converter = html2text.HTML2Text()
            converter.ignore_links = False
            converter.ignore_images = True
            converter.body_width = 0  # No line wrapping

            text = converter.handle(response.text)

            if len(text) > MAX_CONTENT_LENGTH:
                text = text[:MAX_CONTENT_LENGTH]

            return text
        except Exception as e:
            logger.error(f"Fetch failed for URL '{url}': {e}")
            return {"error": str(e)}


def create_research_mcp_server(tools: ResearchTools | None = None):
    """Create and configure the FastMCP server wrapping ResearchTools."""
    from mcp.server.fastmcp import FastMCP

    if tools is None:
        tools = ResearchTools()

    mcp = FastMCP("research")

    @mcp.tool()
    def web_search(query: str, max_results: int = 5) -> str:
        """Search the web using DuckDuckGo and return results."""
        import json

        result = tools.web_search(query, max_results)
        return json.dumps(result, indent=2)

    @mcp.tool()
    def web_fetch(url: str, prompt: str = "") -> str:
        """Fetch a URL and convert its HTML content to plain text."""
        import json

        result = tools.web_fetch(url, prompt)
        if isinstance(result, dict):
            return json.dumps(result, indent=2)
        return result

    return mcp
