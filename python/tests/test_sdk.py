"""Unit tests for the thin Python Incord SDK (Inmem, Insi, Inveda, Incode + retries + SHA-256 verifier)."""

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
    IncordAuthenticationError,
    IncordBinaryError,
    IncordClient,
    IncordNotFoundError,
    IncordRateLimitError,
    IncordValidationError,
    InvedaClient,
    ensure_binary,
)
from incord.binary import archive_name, executable_name, find_local_binary, rust_target, watchman_bundle_candidates
from incord.incode import parse_incode_task_result


class _MockIncordHandler(http.server.BaseHTTPRequestHandler):
    received: list[dict] = []
    flaky_hits: int = 0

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
                "ua": self.headers.get("User-Agent"),
                "body": body,
            }
        )

        mock_svc = self.headers.get("X-Mock-Service")
        if mock_svc == "incu":
            if self.path == "/v1/health":
                self._json(200, {"ok": True, "service": "incu", "stopped": False, "version": "0.1.0"})
                return
            if self.path == "/v1/tools/list_windows" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "list_windows", "result": [{"id": "w-1"}]})
                return
            if self.path == "/v1/call" and self.command == "POST":
                self._json(200, {"ok": True, "tool": body["tool"], "result": {"matched": False}})
                return
            if self.path == "/v1/stop" and self.command == "POST":
                self._json(200, {"ok": True, "stopped": True})
                return

        if mock_svc == "insbx":
            if self.path == "/v1/health":
                self._json(200, {"ok": True, "service": "insbx", "network": "deny", "version": "0.1.0"})
                return
            if self.path == "/v1/doctor":
                self._json(200, {"ok": True, "gaps": []})
                return
            if self.path == "/v1/sandboxes" and self.command == "POST":
                self._json(200, {"ok": True, "id": "insbx-1", "network": (body or {}).get("network", "deny")})
                return
            if self.path == "/v1/sandboxes/insbx-1/run" and self.command == "POST":
                self._json(200, {"ok": True, "exit_code": 0, "stdout": "confined\n"})
                return
            if self.path == "/v1/sandboxes/insbx-1/files" and self.command == "POST":
                self._json(200, {"ok": True, "written": body["path"], "bytes": len(body["content"])})
                return
            if self.path.startswith("/v1/sandboxes/insbx-1/files") and self.command == "GET":
                self._json(200, {"ok": True, "path": "out.txt", "content": "hello"})
                return
            if self.path == "/v1/sandboxes/insbx-1" and self.command == "DELETE":
                self._json(200, {"ok": True, "destroyed": "insbx-1"})
                return
            if self.path == "/v1/stop" and self.command == "POST":
                self._json(200, {"ok": True, "stopped": True})
                return

        if mock_svc == "insi":
            if self.path == "/v1/check" and self.command == "POST":
                self._json(200, {"passed": True, "findings": [], "notes": [f"stage={(body or {}).get('stage', 'all')}"]})
                return
            if self.path == "/v1/lessons/match" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "insi_lessons_for_error", "text": "Match 1"})
                return
            if self.path == "/v1/context" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "insi_context", "text": "Repo context"})
                return

        if mock_svc == "inbrowse":
            if self.path == "/health":
                self._json(200, {"ok": True, "service": "inbrowse", "version": "0.4.2", "tabs": 1})
                return
            if self.path == "/v1/navigate" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "browser_navigate", "url": body["url"]})
                return
            if self.path == "/v1/markdown" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "browser_markdown", "text": "# Incord"})
                return
            if self.path == "/v1/social/search" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "social_search", "source": body["source"]})
                return
            if self.path == "/v1/close" and self.command == "POST":
                self._json(200, {"ok": True, "tool": "browser_close"})
                return

        if self.path == "/v1/memory/health":
            if self.headers.get("X-Test-Flaky") == "1" and _MockIncordHandler.flaky_hits == 0:
                _MockIncordHandler.flaky_hits += 1
                self._json(429, {"error": "rate limit hit"}, extra_headers={"Retry-After": "0"})
                return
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
        if self.path == "/v1/memory/research/categories":
            self._json(200, {"context_categories": ["auto", "equity", "crypto"]})
            return
        if self.path == "/v1/memory/research/context" and self.command == "POST":
            self._json(200, {"category": "equity", "rows": [{"title": "NVDA"}]})
            return
        if self.path == "/v1/search/extract" and self.command == "POST":
            self._json(200, {"ok": True, "url": body["url"], "markdown": "# Clean"})
            return
        if self.path == "/v1/memory/agents/api-pool":
            self._json(200, {"providers": ["anthropic", "gemini"]})
            return
        if self.path == "/v1/memory/agents/incode/credits":
            self._json(200, {"providers": []})
            return
        if self.path == "/health":
            self._json(200, {"ok": True, "service": "inagent-personal"})
            return
        if self.path == "/v1/personal/approvals":
            self._json(200, {"approvals": [{"id": "apr-1", "status": "pending"}]})
            return
        if self.path == "/v1/personal/connectors/dispatch" and self.command == "POST":
            self._json(200, {"ok": True, "queued": True, "platform": body["platform"]})
            return
        if self.path == "/v1/memory/enforcement" and self.command == "POST":
            self._json(
                200,
                {
                    "ok": True,
                    "repeat_block_limit": (body or {}).get("repeat_block_limit", 2),
                    "max_revise_rounds": (body or {}).get("max_revise_rounds", 2),
                },
            )
            return
        if self.path == "/v1/link/status":
            self._json(200, {"linked": True, "connected": True, "account": "u-1"})
            return
        if self.path == "/v1/link/devices":
            self._json(200, {"devices": [{"device_id": "d-1", "name": "iPhone"}]})
            return
        if self.path == "/v1/link/pair/start" and self.command == "POST":
            self._json(200, {"url": "https://incord.ai/app#v=1&c=ABCD", "code": "ABCD"})
            return
        if self.path == "/v1/link/devices/d-1" and self.command == "DELETE":
            self._json(200, {"ok": True, "revoked": "d-1"})
            return
        if self.path == "/v1/memory/intake/pack" and self.command == "POST":
            self._json(200, {"ok": True, "route": "code_locate", "rewritten_request": (body or {}).get("prompt")})
            return
        if self.path == "/v1/memory/intake/state" and self.command == "POST":
            self._json(200, {"ok": True, "active_sessions": 1})
            return
        if self.path.startswith("/v1/memory/intake/state") and self.command == "GET":
            self._json(200, {"ok": True, "sessions": [{"session_id": "s-1", "project": "watchman"}]})
            return
        if self.path == "/v1/memory/intake/busy_route" and self.command == "POST":
            self._json(200, {"ok": True, "action": "steer", "priority": "front"})
            return
        if self.path == "/v1/memory/dna/ai/kb/query" and self.command == "POST":
            self._json(200, {"ok": True, "domain": (body or {}).get("domain", "health"), "cards": [{"title": "Sleep hygiene"}]})
            return
        if self.path.startswith("/v1/agents/peers"):
            self._json(200, {"live": [{"session": "sess-1", "idle_secs": 2}]})
            return
        if self.path == "/v1/agents/message" and self.command == "POST":
            self._json(200, {"sent_to": [body["to"]], "verified": True})
            return
        if self.path.startswith("/v1/owner/proxy/authority"):
            self._json(200, {"ok": True, "level": (body or {}).get("level", 2), "on": True})
            return
        if self.path == "/v1/orch/models":
            self._json(200, {"models": [{"id": "gemini-4-hydrogen"}]})
            return
        if self.path == "/v1/memory/tools/unauthorized":
            self._json(401, {"error": "invalid api key"})
            return
        if self.path == "/v1/memory/tools/missing":
            self._json(404, {"error": "not_found"})
            return
        if self.path == "/v1/memory/tools/limited":
            self._json(429, {"error": "too many requests"}, extra_headers={"Retry-After": "12"})
            return
        self._json(400, {"error": "bad_request", "guide": "Pass a valid project id."})

    def _json(self, code: int, payload: dict, *, extra_headers: dict[str, str] | None = None) -> None:
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(encoded)

    do_GET = _handle
    do_POST = _handle
    do_DELETE = _handle


class IncordSdkTests(unittest.TestCase):
    def test_http_engines_retries_and_typed_errors(self) -> None:
        _MockIncordHandler.received = []
        _MockIncordHandler.flaky_hits = 0
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _MockIncordHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}"
            client = IncordClient(
                base_url=url,
                api_key="k-123",
                bearer_token="tok-456",
                inagent_base_url=url,
            )
            client.inmem._http._default_headers["X-Test-Flaky"] = "1"
            client.inmem._http._retry_base_delay = 0.01

            # Retries once past simulated 429
            self.assertTrue(client.inmem.health()["ok"])
            self.assertTrue(client.inmem.ingest(role="user", content="Ship thin SDKs", cwd="/repo")["stored"])
            self.assertEqual(client.inmem.recall_index("thin sdk", top_k=3)["hits"][0]["conv_id"], "c-1")
            self.assertEqual(client.inmem.commit_scan("/repo")["files"], [])
            self.assertEqual(client.inmem.list_tools(compact=True)["tools"][0]["name"], "context")
            lim = client.inmem.set_guard_escalation_limits(repeat_block_limit=4, max_revise_rounds=3)
            self.assertEqual(lim["repeat_block_limit"], 4)
            self.assertEqual(lim["max_revise_rounds"], 3)
            self.assertTrue(client.inmem.link_status()["linked"])
            self.assertEqual(len(client.inmem.link_devices()["devices"]), 1)
            self.assertEqual(client.inmem.link_pair_start()["code"], "ABCD")
            self.assertEqual(client.inmem.link_revoke_device("d-1")["revoked"], "d-1")
            self.assertEqual(client.inmem.agent_peers(cwd="/repo")["live"][0]["session"], "sess-1")
            self.assertTrue(client.inmem.agent_message(to="sess-1", text="Sync", cwd="/repo")["verified"])
            self.assertEqual(client.inmem.set_proxy_authority("/repo", 2)["level"], 2)
            self.assertEqual(client.inmem.orch_models()["models"][0]["id"], "gemini-4-hydrogen")
            kb_res = client.inmem.query_ai_kb(query="sleep stress tip", domain="health", limit=2)
            self.assertTrue(kb_res["ok"])
            self.assertEqual(kb_res["cards"][0]["title"], "Sleep hygiene")

            # Embedded Inveda
            self.assertIn("equity", client.inveda.categories()["context_categories"])
            self.assertEqual(client.inveda.context(query="NVDA", category="equity")["rows"][0]["title"], "NVDA")

            # Standalone Inveda
            standalone = InvedaClient(mode="standalone", base_url=url)
            self.assertEqual(standalone.extract("https://incord.ai/docs")["markdown"], "# Clean")

            # Incode HTTP pool
            self.assertIn("anthropic", client.incode.api_pool()["providers"])
            self.assertEqual(client.incode.credits()["providers"], [])

            # Inagent personal runtime
            self.assertEqual(client.inagent.health()["service"], "inagent-personal")
            self.assertEqual(client.inagent.approvals()["approvals"][0]["id"], "apr-1")
            disp = client.inagent.dispatch(
                {"platform": "whatsapp", "recipient": "+504", "body": "Ready", "draft_only": True},
                idempotency_key="idem-1",
            )
            self.assertTrue(disp["queued"])

            self.assertEqual(_MockIncordHandler.received[0]["api_key"], "k-123")
            self.assertEqual(_MockIncordHandler.received[0]["auth"], "Bearer tok-456")
            self.assertTrue(str(_MockIncordHandler.received[0]["ua"]).startswith("incord-sdk-py/"))

            # Typed errors
            with self.assertRaises(IncordAuthenticationError):
                client.inmem.call_tool("unauthorized", {})
            with self.assertRaises(IncordNotFoundError):
                client.inmem.call_tool("missing", {})
            with self.assertRaises(IncordValidationError) as ctx_err:
                client.inmem.call_tool("bad_tool", {})
            self.assertEqual(ctx_err.exception.guide, "Pass a valid project id.")

            no_retry = IncordClient(base_url=url, max_retries=0)
            with self.assertRaises(IncordRateLimitError) as rl_err:
                no_retry.inmem.call_tool("limited", {})
            self.assertEqual(rl_err.exception.retry_after_secs, 12.0)
        finally:
            server.shutdown()
            server.server_close()

    def test_parse_incode_task_result(self) -> None:
        parsed = parse_incode_task_result(
            {
                "is_error": False,
                "result": "Added tests",
                "session_id": "sess-1",
                "agent": "incode",
                "model": "claude-sonnet-5-5",
                "usage": {"input_tokens": 1200, "output_tokens": 340, "cache_read_tokens": 800},
                "cost_usd": 0.014,
                "duration_ms": 4200,
                "served_by": ["inmem"],
            }
        )
        self.assertFalse(parsed.is_error)
        self.assertEqual(parsed.result, "Added tests")
        self.assertEqual(parsed.usage.input_tokens, 1200)
        self.assertEqual(parsed.cost_usd, 0.014)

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

            clean_env = {"PATH": "", "INCORD_DISABLE_WATCHMAN_DISCOVERY": "1"}

            with self.assertRaises(IncordBinaryError):
                ensure_binary(
                    BinarySpec("insi", "9.9.9", "incordai/insi", download_base=str(mirror), cache_dir=cache),
                    env=clean_env,
                )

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
                    env=clean_env,
                )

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
                    env=clean_env,
                )

            installed = ensure_binary(
                BinarySpec(
                    "insi",
                    "9.9.9",
                    "incordai/insi",
                    checksums={arc: real_hash},
                    download_base=str(mirror),
                    cache_dir=cache,
                ),
                env=clean_env,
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

    def test_zero_mcp_http_clients_and_watchman_bundle_discovery(self) -> None:
        _MockIncordHandler.received = []
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _MockIncordHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}"
            client = IncordClient(
                base_url=url,
                incu_base_url=url,
                insbx_base_url=url,
                insi_base_url=url,
                inbrowse_base_url=url,
            )
            client.incu._http._default_headers["X-Mock-Service"] = "incu"
            client.insbx._http._default_headers["X-Mock-Service"] = "insbx"
            client.insi._http._default_headers["X-Mock-Service"] = "insi"
            client.inbrowse._http._default_headers["X-Mock-Service"] = "inbrowse"

            self.assertEqual(client.incu.health()["service"], "incu")
            self.assertEqual(client.incu.list_windows()["tool"], "list_windows")
            self.assertEqual(client.incu.call("routine_match", {"phrase": "deploy"})["tool"], "routine_match")
            self.assertTrue(client.incu.stop()["stopped"])

            self.assertEqual(client.insbx.health()["service"], "insbx")
            box = client.insbx.create_sandbox(network="deny")
            self.assertEqual(box["id"], "insbx-1")
            self.assertEqual(client.insbx.write_file("insbx-1", "out.txt", "hello")["bytes"], 5)
            self.assertEqual(client.insbx.read_file("insbx-1", "out.txt")["content"], "hello")
            self.assertEqual(client.insbx.run_in_sandbox("insbx-1", command=["echo", "hi"])["exit_code"], 0)
            self.assertEqual(client.insbx.destroy_sandbox("insbx-1")["destroyed"], "insbx-1")

            chk = client.insi.http_check(repo=".", stage="security", require_committed=True)
            self.assertTrue(chk["passed"])
            self.assertEqual(client.insi.http_lessons_match("FAIL x")["tool"], "insi_lessons_for_error")
            self.assertEqual(client.insi.http_context(topic="app")["tool"], "insi_context")

            self.assertEqual(client.inbrowse.http_health()["service"], "inbrowse")
            self.assertEqual(client.inbrowse.http_navigate("https://incord.ai")["url"], "https://incord.ai")
            self.assertEqual(client.inbrowse.http_markdown()["text"], "# Incord")
            self.assertEqual(client.inbrowse.http_social_search("github", "incord")["source"], "github")
            self.assertEqual(client.inbrowse.http_close()["tool"], "browser_close")

            self.assertEqual(client.inmem.intake_pack(prompt="fix bug", cwd="/repo")["route"], "code_locate")
            self.assertEqual(client.inmem.intake_state(session_id="s-1", compact_state="Ready")["active_sessions"], 1)
            self.assertEqual(len(client.inmem.get_intake_states(cwd="/repo")["sessions"]), 1)
            self.assertEqual(client.inmem.intake_busy_route(prompt="use ghost buttons")["action"], "steer")

            with tempfile.TemporaryDirectory() as tmp_str:
                bin_dir = Path(tmp_str) / "bin"
                bin_dir.mkdir(parents=True)
                wr = executable_name("web-reader")
                iu = executable_name("incu")
                ib = executable_name("insbx")
                for name in (wr, iu, ib):
                    p = bin_dir / name
                    p.write_text(f"fake-{name}")
                    p.chmod(0o755)
                env = {"PATH": str(bin_dir), "INCORD_DISABLE_WATCHMAN_DISCOVERY": "1"}
                self.assertEqual(find_local_binary("inbrowse", env=env), bin_dir / wr)
                self.assertEqual(find_local_binary("incu", env=env), bin_dir / iu)
                self.assertEqual(find_local_binary("insbx", env=env), bin_dir / ib)
                self.assertTrue(
                    any(p.name == "web-reader.exe" for p in watchman_bundle_candidates("inbrowse", system="Windows", env={"LOCALAPPDATA": tmp_str}))
                )
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
