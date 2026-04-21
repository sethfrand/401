from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from offbrand_drive.security import BadPath, resolve_under_root


class ResolveUnderRootTests(unittest.TestCase):
    def test_empty_path_resolves_to_root(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            rp = resolve_under_root(root, "")
            self.assertEqual(rp.rel, "")
            self.assertEqual(rp.abs, root.resolve())

    def test_rejects_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            for rel in ("..", "../x", "a/../b", "a/../../b", "/../x", "..\\x"):
                with self.assertRaises(BadPath, msg=f"expected BadPath for {rel!r}"):
                    resolve_under_root(root, rel)

    def test_normalizes_backslashes(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            rp = resolve_under_root(root, "a\\b\\c.txt")
            self.assertEqual(rp.rel, "a/b/c.txt")
            self.assertTrue(str(rp.abs).endswith(str(Path("a/b/c.txt"))))

