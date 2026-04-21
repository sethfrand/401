# tests/test_research_mcp.py
"""Tests for the research MCP server business logic."""

import pytest
from unittest.mock import MagicMock, patch

from tron.research_mcp import ResearchTools, create_research_mcp_server


class TestWebSearch:
    def test_returns_results(self):
        """web_search returns normalized results from DDGS."""
        mock_ddgs = MagicMock()
        mock_ddgs.text.return_value = [
            {"title": "Result 1", "href": "https://example.com/1", "body": "Snippet 1"},
            {"title": "Result 2", "href": "https://example.com/2", "body": "Snippet 2"},
        ]

        tools = ResearchTools()
        with patch("tron.research_mcp.DDGS", return_value=mock_ddgs):
            results = tools.web_search("test query")

        assert len(results) == 2
        assert results[0] == {
            "title": "Result 1",
            "url": "https://example.com/1",
            "snippet": "Snippet 1",
        }
        assert results[1] == {
            "title": "Result 2",
            "url": "https://example.com/2",
            "snippet": "Snippet 2",
        }
        mock_ddgs.text.assert_called_once_with("test query", max_results=5)

    def test_respects_max_results(self):
        """web_search passes max_results to DDGS."""
        mock_ddgs = MagicMock()
        mock_ddgs.text.return_value = [
            {"title": "Only One", "href": "https://example.com/1", "body": "Snippet"},
        ]

        tools = ResearchTools()
        with patch("tron.research_mcp.DDGS", return_value=mock_ddgs):
            results = tools.web_search("test query", max_results=1)

        assert len(results) == 1
        mock_ddgs.text.assert_called_once_with("test query", max_results=1)

    def test_handles_search_error(self):
        """web_search returns error dict on exception."""
        mock_ddgs = MagicMock()
        mock_ddgs.text.side_effect = Exception("Network timeout")

        tools = ResearchTools()
        with patch("tron.research_mcp.DDGS", return_value=mock_ddgs):
            result = tools.web_search("failing query")

        assert isinstance(result, dict)
        assert "error" in result
        assert "Network timeout" in result["error"]


class TestWebFetch:
    def test_fetches_and_converts_html(self):
        """web_fetch fetches URL and converts HTML to text."""
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.text = "<html><body><h1>Hello World</h1><p>Content here</p></body></html>"
        mock_response.raise_for_status = MagicMock()

        tools = ResearchTools()
        with patch("tron.research_mcp.requests.get", return_value=mock_response):
            result = tools.web_fetch("https://example.com")

        assert "Hello World" in result
        assert "Content here" in result
        # Should not contain raw HTML tags
        assert "<h1>" not in result

    def test_truncates_long_content(self):
        """web_fetch truncates content exceeding 10K chars."""
        long_html = "<html><body>" + "x" * 20000 + "</body></html>"
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.text = long_html
        mock_response.raise_for_status = MagicMock()

        tools = ResearchTools()
        with patch("tron.research_mcp.requests.get", return_value=mock_response):
            result = tools.web_fetch("https://example.com/long")

        assert len(result) <= 10000

    def test_handles_fetch_error(self):
        """web_fetch returns error dict on exception."""
        tools = ResearchTools()
        with patch(
            "tron.research_mcp.requests.get",
            side_effect=Exception("Connection refused"),
        ):
            result = tools.web_fetch("https://bad-url.example.com")

        assert isinstance(result, dict)
        assert "error" in result
        assert "Connection refused" in result["error"]


class TestMCPServer:
    def test_create_research_mcp_server_returns_server(self):
        """create_research_mcp_server returns a FastMCP instance."""
        server = create_research_mcp_server()
        assert server is not None
        assert server.name == "research"
