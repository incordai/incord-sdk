"""Unit tests for the thin Python Incord SDK (Inmem + Insi + SHA-256 binary verifier)."""

from __future__ import annotations

import hashlib
import http.server
import io
import json
import os
import tarfile
import tempfile
import threading
import unittest
from pathlib import Path

from incord import (
    BinarySpec,
    IncordBinaryError,
    IncordClient,
    IncordHttpError,
    ensure_binary,
)
from incord.binary import archive_name, executable_name, rust_target


class _MockInmemHandler(http.server.BaseHTTPRequestHandler):
    received: list[dict] = []

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return

    def _handle(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8") if length > 0 else ""
        body = json.loads(raw) if raw else None
        self.received.append(
            {
                "method": self.command,
                "path": self.path,
                "api_key": self.headers.get("X-API-Key"),
                "auth": self.headers.get("Authorization"),
                "body": body,
            }
        )

        if self.path == "/v1/memory/health":
            self._json(200, {"ok": True, "service": "inmem", "version": "1.0.7"})
            return
        if self.path == "/v1/memory/messages" and self.command == "POST":
            self._json(201, {"msg_id": "c-1#0", "conv_id": "c-1", "idx": 0, "stored": True})
            return
        if self.path == "/v1/memory/recall/index" and self.command == "POST":
            self._json(200, {"hits": [{"conv_id": "c-1", "idx": 0, "preview": "Thin SDK"}]})
            return
        if self.path == "/v1/memory/guard/commit-scan" and self.command == "POST":
            self._json(200, {"files": [], "found": [], "staged": [], "boundary_leaks": []})
            return
        if self.path == "/v1/memory/tools?compact=1":
            self._json(200, {"tools": [{"name": "context", "description": "One-call context"}]})
            return
        if self.path == "/v1/memory/tools/context" and self.command == "POST":
            self._json(200, {"rules": [], "facts": []})
            return
        self._json(400, {"error": "bad_request", "guide": "Pass a valid project id."})

    def _json(self, code: int, payload: dict) -> None:
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    do_GET = _handle
    do_POST = _handle


class IncordSdkTests(unittest.TestCase):
    def test_inmem_client_rest_contract_and_errors(self) -> None:
        _MockInmemHandler.received = []
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _MockInmemHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}"
            client = IncordClient(base_url=url, api_key="k-123", bearer_token="tok-456")

            self.assertTrue(client.inmem.health()["ok"])
            ing = client.inmem.ingest(role="user", content="Ship thin SDKs", cwd="/repo")
            self.assertTrue(ing["stored"])

            hits = client.inmem.recall_index("thin sdk", top_k=3)
            self.assertEqual(hits["hits"][0]["conv_id"], "c-1")

            scan = client.inmem.commit_scan("/repo")
            self.assertEqual(scan["files"], [])

            tools = client.inmem.list_tools(compact=True)
            self.assertEqual(tools["tools"][0]["name"], "context")

            ctx = client.inmem.context("sdk design", cwd="/repo")
            self.assertEqual(ctx["rules"], [])

            self.assertEqual(_MockInmemHandler.received[0]["api_key"], "k-123")
            self.assertEqual(_MockInmemHandler.received[0]["auth"], "Bearer tok-456")

            with self.assertRaises(IncordHttpError) as ctx_err:
                client.inmem.call_tool("missing_tool", {})
            self.assertEqual(ctx_err.exception.status, 400)
            self.assertEqual(ctx_err.exception.guide, "Pass a valid project id.")
        finally:
            server.shutdown()
            server.server_close()

    def test_binary_sha256_verification_and_atomic_install(self) -> None:
        tgt = rust_target()
        self.assertIsNotNone(tgt)
        assert tgt is not None
        exe = executable_name("insi")
        arc = archive_name("insi", "9.9.9", tgt)

        with tempfile.TemporaryDirectory() as tmp_str:
            tmp = Path(tmp_str)
            mirror = tmp / "mirror"
            cache = tmp / "cache"
            mirror.mkdir()

            archive_path = mirror / arc
            payload = b"fake-insi-payload"
            with tarfile.open(archive_path, "w:gz") as tar:
                info = tarfile.TarInfo(name=exe)
                info.size = len(payload)
                tar.addfile(info, io.BytesIO(payload))
            real_hash = hashlib.sha256(archive_path.read_bytes()).hexdigest()

            # Missing checksum -> rejected
            with self.assertRaises(IncordBinaryError):
                ensure_binary(
                    BinarySpec("insi", "9.9.9", "incordai/insi", download_base=str(mirror), cache_dir=cache),
                    env={"PATH": ""},
                )

            # Tampered checksum -> rejected
            with self.assertRaises(IncordBinaryError):
                ensure_binary(
                    BinarySpec(
                        "insi",
                        "9.9.9",
                        "incordai/insi",
                        checksums={arc: "0" * 64},
                        download_base=str(mirror),
                        cache_dir=cache,
                    ),
                    env={"PATH": ""},
                )

            # Non-https URL -> rejected
            with self.assertRaises(IncordBinaryError):
                ensure_binary(
                    BinarySpec(
                        "insi",
                        "9.9.9",
                        "incordai/insi",
                        checksums={arc: real_hash},
                        download_base="http://evil.example.com",
                        cache_dir=cache,
                    ),
                    env={"PATH": ""},
                )

            # Valid checksum -> atomically installed
            installed = ensure_binary(
                BinarySpec(
                    "insi",
                    "9.9.9",
                    "incordai/insi",
                    checksums={arc: real_hash},
                    download_base=str(mirror),
                    cache_dir=cache,
                ),
                env={"PATH": ""},
            )
            self.assertTrue(installed.is_file())
            self.assertEqual(installed.read_bytes(), payload)

    def test_insi_client_against_real_local_binary_if_present(self) -> None:
        real_insi = Path(r"D:\Projects\watchman\src-tauri\binaries\insi-x86_64-pc-windows-msvc.exe")
        if os.name == "nt" and real_insi.is_file():
            with tempfile.TemporaryDirectory() as tmp_repo:
                client = IncordClient(insi_binary_path=real_insi)
                report = client.insi.check(tmp_repo)
                self.assertTrue(report.passed)
                self.assertEqual(report.findings, [])


if __name__ == "__main__":
    unittest.main()
