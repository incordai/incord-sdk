import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  IncordAuthenticationError,
  IncordBinaryError,
  IncordClient,
  IncordNotFoundError,
  IncordRateLimitError,
  IncordValidationError,
  InvedaClient,
  archiveName,
  ensureBinary,
  executableName,
  findLocalBinary,
  parseIncodeTaskResult,
  rustTarget,
  sha256Hex,
  watchmanBundleCandidates,
} from "../src/index.js";

function startMockServer() {
  const received: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: unknown }> = [];
  let transientHits = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const body = raw ? JSON.parse(raw) : null;
      received.push({ method: req.method ?? "GET", url: req.url ?? "/", headers: req.headers, body });

      const mockSvc = String(req.headers["x-mock-service"] ?? "");
      if (mockSvc === "incu") {
        if (req.url === "/v1/health") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, service: "incu", stopped: false, tier: "workspace-write", version: "0.1.0" }));
          return;
        }
        if (req.url === "/v1/tools") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tools: [{ name: "list_windows" }, { name: "routine_match" }] }));
          return;
        }
        if (req.url === "/v1/tools/list_windows" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "list_windows", result: [{ id: "w-1", title: "Editor" }] }));
          return;
        }
        if (req.url === "/v1/call" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: body?.tool, result: { matched: false } }));
          return;
        }
        if (req.url === "/v1/stop" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, stopped: true }));
          return;
        }
      }

      if (mockSvc === "insbx") {
        if (req.url === "/v1/health") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, service: "insbx", network: "deny", max_wall_secs: 600, keep: false, version: "0.1.0" }));
          return;
        }
        if (req.url === "/v1/doctor") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, gaps: [] }));
          return;
        }
        if (req.url === "/v1/check" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, gaps: [] }));
          return;
        }
        if (req.url === "/v1/tools") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tools: [{ name: "sandbox_create" }, { name: "sandbox_run" }] }));
          return;
        }
        if (req.url === "/v1/sandboxes" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, id: "insbx-1", network: body?.network ?? "deny" }));
          return;
        }
        if (req.url === "/v1/sandboxes/insbx-1" && req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, id: "insbx-1", runs: 0 }));
          return;
        }
        if (req.url === "/v1/sandboxes/insbx-1/run" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, exit_code: 0, stdout: "confined\n", command: body?.command }));
          return;
        }
        if (req.url === "/v1/sandboxes/insbx-1/files" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, written: body?.path, bytes: String(body?.content ?? "").length }));
          return;
        }
        if (req.url?.startsWith("/v1/sandboxes/insbx-1/files") && req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, path: "out.txt", content: "hello" }));
          return;
        }
        if (req.url === "/v1/sandboxes/insbx-1" && req.method === "DELETE") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, destroyed: "insbx-1" }));
          return;
        }
        if (req.url === "/v1/stop" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, stopped: true }));
          return;
        }
      }

      if (mockSvc === "insi") {
        if (req.url === "/v1/health") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, service: "insi", version: "0.1.0" }));
          return;
        }
        if (req.url === "/v1/doctor") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, checks: [] }));
          return;
        }
        if (req.url === "/v1/check" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ passed: true, findings: [], notes: [`stage=${body?.stage ?? "all"}`] }));
          return;
        }
        if (req.url === "/v1/briefing" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "insi_briefing", text: "Prior lesson" }));
          return;
        }
        if (req.url === "/v1/lessons/match" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "insi_lessons_for_error", text: "Match 1" }));
          return;
        }
        if (req.url === "/v1/context" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "insi_context", text: "Repo context" }));
          return;
        }
        if (req.url === "/v1/stop" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, stopped: true }));
          return;
        }
      }

      if (mockSvc === "inbrowse") {
        if (req.url === "/health") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, service: "inbrowse", version: "0.4.2", tabs: 1 }));
          return;
        }
        if (req.url === "/v1/tools") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, count: 43, tools: [{ name: "browser_navigate" }] }));
          return;
        }
        if (req.url === "/v1/navigate" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "browser_navigate", url: body?.url }));
          return;
        }
        if (req.url === "/v1/markdown" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "browser_markdown", text: "# Incord" }));
          return;
        }
        if (req.url === "/v1/social/search" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "social_search", source: body?.source, rows: [] }));
          return;
        }
        if (req.url === "/v1/close" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, tool: "browser_close" }));
          return;
        }
      }

      if (req.url === "/v1/memory/health") {
        // First hit simulates transient 429 rate limit with Retry-After: 0 to prove automatic retry.
        if (req.headers["x-test-flaky"] === "1" && transientHits === 0) {
          transientHits += 1;
          res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "0" });
          res.end(JSON.stringify({ error: "rate limit hit; retry_after_secs=0" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            service: "inmem",
            version: "1.0.7",
            tenant_count: 1,
            embedded: true,
            accelerator_fallback: null,
            reranker: null,
            models: [],
            memory: {
              working_set_bytes: 1024,
              private_bytes: 512,
              embedder_token_table_bytes: 128,
              vector_index_heap_bytes: 256,
            },
            stores: [],
            stores_alerts: 0,
            longest_read_ms: 2,
            longest_write_ms: 4,
          }),
        );
        return;
      }

      if (req.url === "/v1/memory/messages" && req.method === "POST") {
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            msg_id: "c-1#0-20261209T120000Z",
            conv_id: "c-1",
            idx: 0,
            timestamp: 1796817600,
            embedded: true,
            redacted: false,
            stored: true,
            project: "demo",
          }),
        );
        return;
      }

      if (req.url === "/v1/memory/recall/index" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            hits: [
              {
                msg_id: "c-1#0",
                conv_id: "c-1",
                idx: 0,
                role: "user",
                preview: "Ship thin SDKs only",
                timestamp: 1796817600,
                score: 0.94,
              },
            ],
          }),
        );
        return;
      }

      if (req.url === "/v1/memory/guard/commit-scan" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ files: [], found: [], staged: [], boundary_leaks: [] }));
        return;
      }

      if (req.url === "/v1/memory/tools?compact=1") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ tools: [{ name: "context", description: "One-call context" }] }));
        return;
      }

      if (req.url === "/v1/memory/tools/context" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ rules: [], facts: [], matches: [] }));
        return;
      }

      if (req.url === "/v1/memory/enforcement" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            repeat_block_limit: body?.repeat_block_limit ?? 2,
            max_revise_rounds: body?.max_revise_rounds ?? 2,
          }),
        );
        return;
      }

      if (req.url === "/v1/link/status") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ linked: true, connected: true, account: "owner@incord.ai" }));
        return;
      }

      if (req.url === "/v1/link/devices") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ devices: [{ id: "dev-1", name: "Owner Phone" }] }));
        return;
      }

      if (req.url === "/v1/link/pair/start" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, code: "123456", url: "https://incord.ai/pair/123456" }));
        return;
      }

      if (req.url === "/v1/link/devices/dev-1" && req.method === "DELETE") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, revoked: "dev-1" }));
        return;
      }
      if (req.url === "/v1/memory/intake/pack" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, route: "code_locate", rewritten_request: body?.prompt }));
        return;
      }
      if (req.url === "/v1/memory/intake/state" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, active_sessions: 1 }));
        return;
      }
      if (req.url?.startsWith("/v1/memory/intake/state") && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, sessions: [{ session_id: "s-1", project: "watchman", compact_state: "Ready" }] }));
        return;
      }
      if (req.url === "/v1/memory/intake/busy_route" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, action: "steer", priority: "front" }));
        return;
      }
      if (req.url === "/v1/memory/dna/ai/kb/query" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, domain: body?.domain ?? "health", cards: [{ title: "Sleep hygiene" }] }));
        return;
      }
      if (req.url?.startsWith("/v1/agents/peers")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ live: [{ session: "sess-1", idle_secs: 2 }] }));
        return;
      }
      if (req.url === "/v1/agents/message" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sent_to: [body?.to], verified: true }));
        return;
      }
      if (req.url?.startsWith("/v1/owner/proxy/authority")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, level: body?.level ?? 2, on: true, mode: "decide" }));
        return;
      }
      if (req.url === "/v1/orch/models") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: [{ id: "gemini-4-hydrogen" }] }));
        return;
      }

      // Embedded Inveda routes
      if (req.url === "/v1/memory/research/categories") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ context_categories: ["auto", "equity", "crypto"], news_categories: ["tech", "finance"] }));
        return;
      }

      if (req.url === "/v1/memory/research/context" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            category: "equity",
            query: body?.query ?? "",
            sources_used: ["markets", "edgar"],
            elapsed_ms: 42,
            sections: { markets: [] },
            rows: [{ title: "NVDA", url: "https://example.com/nvda", summary: "Up 2%", date: "2026-12-09", source: "markets" }],
          }),
        );
        return;
      }

      // Standalone Inveda routes
      if (req.url === "/v1/search/extract" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            source: "extract",
            url: body?.url ?? "",
            title: "Docs",
            chars: 120,
            text: "Clean text",
            markdown: "# Clean",
            via: "inbrowse",
            rows: [],
          }),
        );
        return;
      }

      // Incode Watchman HTTP pool routes
      if (req.url === "/v1/memory/agents/api-pool") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ providers: ["anthropic", "gemini", "openai"] }));
        return;
      }

      if (req.url === "/v1/memory/agents/incode/credits") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ providers: [] }));
        return;
      }

      // Inagent personal runtime routes
      if (req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, service: "inagent-personal" }));
        return;
      }
      if (req.url === "/v1/personal/approvals") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ approvals: [{ id: "apr-1", status: "pending" }] }));
        return;
      }
      if (req.url === "/v1/personal/connectors/dispatch" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, queued: true, platform: body?.platform }));
        return;
      }

      // Typed error tests
      if (req.url === "/v1/memory/tools/unauthorized") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid api key" }));
        return;
      }
      if (req.url === "/v1/memory/tools/missing") {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "not_found" }));
        return;
      }
      if (req.url === "/v1/memory/tools/limited") {
        res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "12" });
        res.end(JSON.stringify({ error: "too many requests" }));
        return;
      }

      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "bad_request", guide: "Pass a valid project id." }));
    });
  });

  return new Promise<{ url: string; received: typeof received; close: () => Promise<void> }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === "object");
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        received,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

describe("@incordai/sdk HTTP engines (Inmem, Inveda, Incode pool) & resilience", () => {
  it("calls all HTTP endpoints with auth, retries transient 429, and raises typed errors", async () => {
    const srv = await startMockServer();
    try {
      const client = new IncordClient({
        baseUrl: srv.url,
        apiKey: "test-api-key",
        bearerToken: "test-bearer",
        inmem: { headers: { "X-Test-Flaky": "1" }, retryBaseDelayMs: 10 },
        inagent: { baseUrl: srv.url },
      });

      // Health hits 429 once then succeeds via automatic retry!
      const health = await client.inmem.health();
      assert.equal(health.ok, true);
      assert.equal(health.service, "inmem");

      const ingested = await client.inmem.ingest({
        role: "user",
        content: "Keep core Rust engines private; publish thin SDKs.",
        cwd: "/repo/app",
      });
      assert.equal(ingested.stored, true);

      const recall = await client.inmem.recallIndex({ query: "thin SDK", top_k: 3 });
      assert.equal(recall.hits[0]?.conv_id, "c-1");

      const scan = await client.inmem.commitScan("/repo/app");
      assert.deepEqual(scan.files, []);

      const tools = await client.inmem.listTools({ compact: true });
      assert.equal(tools.tools[0]?.name, "context");

      const limits = await client.inmem.setGuardEscalationLimits({ repeat_block_limit: 4, max_revise_rounds: 3 });
      assert.equal(limits.repeat_block_limit, 4);
      assert.equal(limits.max_revise_rounds, 3);

      const linkSt = await client.inmem.linkStatus();
      assert.equal(linkSt.linked, true);
      const linkDevs = await client.inmem.linkDevices();
      assert.ok(Array.isArray(linkDevs.devices));
      const pair = await client.inmem.linkPairStart();
      assert.equal(pair.code, "123456");
      const revoked = await client.inmem.linkRevokeDevice("dev-1");
      assert.equal(revoked.revoked, "dev-1");
      const peers = await client.inmem.agentPeers({ cwd: "/repo/app" });
      assert.ok(Array.isArray(peers.live));
      const msgRes = await client.inmem.agentMessage({ to: "sess-1", text: "Sync tests", cwd: "/repo/app" });
      assert.equal(msgRes.verified, true);
      const authLvl = await client.inmem.setProxyAuthority("/repo/app", 2);
      assert.equal(authLvl.level, 2);
      const orchModels = await client.inmem.orchModels();
      assert.ok(Array.isArray(orchModels.models));
      const aiKb = await client.inmem.queryAiKb({ query: "sleep stress tip", domain: "health", limit: 2 });
      assert.equal(aiKb.ok, true);
      assert.equal((aiKb.cards as Array<{ title: string }>)[0]?.title, "Sleep hygiene");

      // Embedded Inveda
      const cats = await client.inveda.categories();
      assert.ok(Array.isArray(cats.context_categories));
      const ctx = await client.inveda.context({ query: "NVDA", category: "equity", window: "24h" });
      assert.equal(ctx.rows[0]?.title, "NVDA");

      // Standalone Inveda
      const standalone = new InvedaClient({ mode: "standalone", baseUrl: srv.url });
      const extracted = await standalone.extract("https://incord.ai/docs");
      assert.equal(extracted.ok, true);
      assert.equal(extracted.markdown, "# Clean");

      // Incode Watchman HTTP pool
      const pool = await client.incode.apiPool();
      assert.ok(Array.isArray(pool.providers));
      const credits = await client.incode.credits();
      assert.ok(Array.isArray(credits.providers));

      // Inagent personal runtime
      const iaHealth = await client.inagent.health();
      assert.equal(iaHealth.service, "inagent-personal");
      const approvals = await client.inagent.approvals();
      assert.ok(Array.isArray(approvals.approvals));
      const dispatched = await client.inagent.dispatch(
        { platform: "whatsapp", recipient: "+504", body: "Ready", draft_only: true },
        { idempotencyKey: "idem-1" },
      );
      assert.equal(dispatched.queued, true);

      // Verify auth headers & User-Agent
      assert.equal(srv.received[0]?.headers["x-api-key"], "test-api-key");
      assert.equal(srv.received[0]?.headers["authorization"], "Bearer test-bearer");
      assert.match(String(srv.received[0]?.headers["user-agent"]), /^@incordai\/sdk\//);

      // Typed error hierarchy
      await assert.rejects(() => client.inmem.callTool("unauthorized", {}), IncordAuthenticationError);
      await assert.rejects(() => client.inmem.callTool("missing", {}), IncordNotFoundError);
      await assert.rejects(
        () => client.inmem.callTool("nonexistent", {}),
        (err: unknown) => {
          assert.ok(err instanceof IncordValidationError);
          assert.equal(err.guide, "Pass a valid project id.");
          return true;
        },
      );

      const noRetry = new IncordClient({ baseUrl: srv.url, maxRetries: 0 });
      await assert.rejects(
        () => noRetry.inmem.callTool("limited", {}),
        (err: unknown) => {
          assert.ok(err instanceof IncordRateLimitError);
          assert.equal(err.retryAfterSecs, 12);
          return true;
        },
      );
    } finally {
      await srv.close();
    }
  });
});

describe("@incordai/sdk binary verification, InsiClient & IncodeClient", () => {
  it("parses Incode JSON task result cleanly", () => {
    const parsed = parseIncodeTaskResult(
      {
        is_error: false,
        result: "Added tests",
        session_id: "sess-1",
        agent: "incode",
        model: "claude-sonnet-5-5",
        usage: { input_tokens: 1200, output_tokens: 340, cache_creation_tokens: 0, cache_read_tokens: 800 },
        cost_usd: 0.014,
        duration_ms: 4200,
        served_by: ["inmem"],
      },
      0,
      "",
    );
    assert.equal(parsed.isError, false);
    assert.equal(parsed.result, "Added tests");
    assert.equal(parsed.usage.inputTokens, 1200);
    assert.equal(parsed.usage.cacheReadTokens, 800);
    assert.equal(parsed.costUsd, 0.014);
  });

  it("rejects missing checksums, tampered archives, and insecure http:// mirrors", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "incord-sdk-test-"));
    try {
      const target = rustTarget();
      assert.ok(target, "current platform must map to a Rust target");
      const exe = executableName("insi");
      const arc = archiveName("insi", "9.9.9", target);

      const srcDir = path.join(tmp, "src");
      const mirrorDir = path.join(tmp, "mirror");
      const cacheDir = path.join(tmp, "cache");
      fs.mkdirSync(srcDir, { recursive: true });
      fs.mkdirSync(mirrorDir, { recursive: true });

      fs.writeFileSync(path.join(srcDir, exe), "fake-insi-binary");
      const tarBin =
        process.platform === "win32"
          ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
          : "tar";
      const archivePath = path.join(mirrorDir, arc);
      execFileSync(tarBin, ["-czf", archivePath, "-C", srcDir, exe]);
      const realHash = sha256Hex(fs.readFileSync(archivePath));

      const cleanEnv = { PATH: "", INCORD_DISABLE_WATCHMAN_DISCOVERY: "1" };

      await assert.rejects(
        () =>
          ensureBinary(
            { product: "insi", version: "9.9.9", releaseRepo: "incordai/insi", downloadBase: mirrorDir, cacheDir },
            cleanEnv,
          ),
        IncordBinaryError,
      );

      await assert.rejects(
        () =>
          ensureBinary(
            {
              product: "insi",
              version: "9.9.9",
              releaseRepo: "incordai/insi",
              downloadBase: mirrorDir,
              cacheDir,
              checksums: { [arc]: "0".repeat(64) },
            },
            cleanEnv,
          ),
        IncordBinaryError,
      );

      await assert.rejects(
        () =>
          ensureBinary(
            {
              product: "insi",
              version: "9.9.9",
              releaseRepo: "incordai/insi",
              downloadBase: "http://evil.example.com",
              cacheDir,
              checksums: { [arc]: realHash },
            },
            cleanEnv,
          ),
        IncordBinaryError,
      );

      const installed = await ensureBinary(
        {
          product: "insi",
          version: "9.9.9",
          releaseRepo: "incordai/insi",
          downloadBase: mirrorDir,
          cacheDir,
          checksums: { [arc]: realHash },
        },
        cleanEnv,
      );
      assert.ok(fs.existsSync(installed));
      assert.equal(fs.readFileSync(installed, "utf8"), "fake-insi-binary");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("executes real local Insi binary when present on host", async () => {
    const realInsi = "D:\\Projects\\watchman\\src-tauri\\binaries\\insi-x86_64-pc-windows-msvc.exe";
    if (process.platform === "win32" && fs.existsSync(realInsi)) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "incord-insi-live-"));
      try {
        const client = new IncordClient({ insi: { binaryPath: realInsi } });
        const report = await client.insi.check(tmp);
        assert.equal(report.passed, true);
        assert.deepEqual(report.findings, []);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
  });

  it("supports 0-MCP HTTP clients (Incu, Insbx, Insi, Inbrowse) and web-reader/incu/insbx discovery", async () => {
    const srv = await startMockServer();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "incord-sdk-discovery-"));
    try {
      const client = new IncordClient({
        baseUrl: srv.url,
        incu: { baseUrl: srv.url, headers: { "x-mock-service": "incu" } },
        insbx: { baseUrl: srv.url, headers: { "x-mock-service": "insbx" } },
        insi: { baseUrl: srv.url, headers: { "x-mock-service": "insi" } },
        inbrowse: { baseUrl: srv.url, headers: { "x-mock-service": "inbrowse" } },
      });

      const incuHealth = await client.incu.health();
      assert.equal(incuHealth.service, "incu");
      const winList = await client.incu.listWindows();
      assert.equal(winList.tool, "list_windows");
      const routine = await client.incu.call("routine_match", { phrase: "deploy app" });
      assert.equal(routine.tool, "routine_match");
      assert.equal((await client.incu.stop()).stopped, true);

      const boxHealth = await client.insbx.health();
      assert.equal(boxHealth.service, "insbx");
      const box = await client.insbx.createSandbox({ network: "deny" });
      assert.equal(box.id, "insbx-1");
      const written = await client.insbx.writeFile("insbx-1", "out.txt", "hello");
      assert.equal(written.bytes, 5);
      const read = await client.insbx.readFile("insbx-1", "out.txt");
      assert.equal(read.content, "hello");
      const runRes = await client.insbx.runInSandbox("insbx-1", { command: ["echo", "confined"] });
      assert.equal(runRes.exit_code, 0);
      assert.equal((await client.insbx.destroySandbox("insbx-1")).destroyed, "insbx-1");

      const insiCheck = await client.insi.httpCheck({ repo: ".", stage: "security", require_committed: true });
      assert.equal(insiCheck.passed, true);
      assert.equal((await client.insi.httpLessonsMatch({ error: "FAIL x" })).tool, "insi_lessons_for_error");
      assert.equal((await client.insi.httpContext({ topic: "app" })).tool, "insi_context");

      assert.equal((await client.inbrowse.httpHealth()).service, "inbrowse");
      assert.equal((await client.inbrowse.httpNavigate({ url: "https://incord.ai" })).url, "https://incord.ai");
      assert.equal((await client.inbrowse.httpMarkdown()).text, "# Incord");
      assert.equal((await client.inbrowse.httpSocialSearch({ source: "github", query: "incord" })).source, "github");
      assert.equal((await client.inbrowse.httpClose()).tool, "browser_close");

      assert.equal((await client.inmem.intakePack({ prompt: "fix bug", cwd: "/repo" })).route, "code_locate");
      assert.equal((await client.inmem.intakeState({ session_id: "s-1", compact_state: "Ready" })).active_sessions, 1);
      assert.equal(Array.isArray((await client.inmem.getIntakeStates({ cwd: "/repo" })).sessions), true);
      assert.equal((await client.inmem.intakeBusyRoute({ prompt: "use ghost buttons" })).action, "steer");

      // Verify web-reader alias + incu/insbx bundle resolution without network calls
      const binDir = path.join(tmp, "bin");
      fs.mkdirSync(binDir, { recursive: true });
      const webReaderExe = executableName("web-reader" as never);
      const incuExe = executableName("incu");
      const insbxExe = executableName("insbx");
      for (const name of [webReaderExe, incuExe, insbxExe]) {
        const p = path.join(binDir, name);
        fs.writeFileSync(p, `fake-${name}`);
        if (process.platform !== "win32") fs.chmodSync(p, 0o755);
      }

      const env = { PATH: binDir, INCORD_DISABLE_WATCHMAN_DISCOVERY: "1" };
      assert.equal(findLocalBinary("inbrowse", { env }), path.join(binDir, webReaderExe));
      assert.equal(findLocalBinary("incu", { env }), path.join(binDir, incuExe));
      assert.equal(findLocalBinary("insbx", { env }), path.join(binDir, insbxExe));
      assert.ok(watchmanBundleCandidates("inbrowse", "win32", { LOCALAPPDATA: tmp }).some((p) => p.endsWith("web-reader.exe")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      await srv.close();
    }
  });
});
