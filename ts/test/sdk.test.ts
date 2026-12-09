import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  IncordBinaryError,
  IncordClient,
  IncordHttpError,
  archiveName,
  ensureBinary,
  executableName,
  rustTarget,
  sha256Hex,
} from "../src/index.js";

function startMockServer() {
  const received: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: unknown }> = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const body = raw ? JSON.parse(raw) : null;
      received.push({ method: req.method ?? "GET", url: req.url ?? "/", headers: req.headers, body });

      if (req.url === "/v1/memory/health") {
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

describe("@incord/sdk InmemClient", () => {
  it("calls real Inmem REST endpoints with auth headers and parses typed errors", async () => {
    const srv = await startMockServer();
    try {
      const client = new IncordClient({
        baseUrl: srv.url,
        apiKey: "test-api-key",
        bearerToken: "test-bearer",
      });

      const health = await client.inmem.health();
      assert.equal(health.ok, true);
      assert.equal(health.service, "inmem");

      const ingested = await client.inmem.ingest({
        role: "user",
        content: "Keep core Rust engines private; publish thin SDKs.",
        cwd: "/repo/app",
      });
      assert.equal(ingested.stored, true);
      assert.equal(ingested.project, "demo");

      const recall = await client.inmem.recallIndex({ query: "thin SDK", top_k: 3 });
      assert.equal(recall.hits.length, 1);
      assert.equal(recall.hits[0]?.conv_id, "c-1");

      const scan = await client.inmem.commitScan("/repo/app");
      assert.deepEqual(scan.files, []);

      const tools = await client.inmem.listTools({ compact: true });
      assert.equal(tools.tools[0]?.name, "context");

      const ctx = await client.inmem.context({ query: "sdk design", cwd: "/repo/app" });
      assert.ok(Array.isArray(ctx.rules));

      assert.equal(srv.received[0]?.headers["x-api-key"], "test-api-key");
      assert.equal(srv.received[0]?.headers["authorization"], "Bearer test-bearer");

      await assert.rejects(
        () => client.inmem.callTool("nonexistent", {}),
        (err: unknown) => {
          assert.ok(err instanceof IncordHttpError);
          assert.equal(err.status, 400);
          assert.equal(err.guide, "Pass a valid project id.");
          return true;
        },
      );
    } finally {
      await srv.close();
    }
  });
});

describe("@incord/sdk binary verification & InsiClient", () => {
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
      const tarBin = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
      const archivePath = path.join(mirrorDir, arc);
      execFileSync(tarBin, ["-czf", archivePath, "-C", srcDir, exe]);
      const realHash = sha256Hex(fs.readFileSync(archivePath));

      // 1. Missing checksum -> refused
      await assert.rejects(
        () =>
          ensureBinary(
            {
              product: "insi",
              version: "9.9.9",
              releaseRepo: "incordai/insi",
              downloadBase: mirrorDir,
              cacheDir,
            },
            { PATH: "" },
          ),
        IncordBinaryError,
      );

      // 2. Tampered checksum -> refused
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
            { PATH: "" },
          ),
        IncordBinaryError,
      );

      // 3. Insecure http:// -> refused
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
            { PATH: "" },
          ),
        IncordBinaryError,
      );

      // 4. Valid pinned SHA-256 -> verified & atomically cached
      const installed = await ensureBinary(
        {
          product: "insi",
          version: "9.9.9",
          releaseRepo: "incordai/insi",
          downloadBase: mirrorDir,
          cacheDir,
          checksums: { [arc]: realHash },
        },
        { PATH: "" },
      );
      assert.ok(fs.existsSync(installed));
      assert.equal(fs.readFileSync(installed, "utf8"), "fake-insi-binary");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("parses Insi check JSON reports cleanly on both pass (exit 0) and findings (exit 1)", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "incord-insi-stub-"));
    try {
      const stub =
        process.platform === "win32" ? path.join(tmp, "insi-stub.cmd") : path.join(tmp, "insi-stub.sh");
      if (process.platform === "win32") {
        fs.writeFileSync(
          stub,
          [
            "@echo off",
            'echo %* | findstr /C:"fail-repo" >nul',
            "if %errorlevel%==0 (",
            '  echo {"passed":false,"findings":["POLICY_MUTATION_LEAK: secret leaked"],"notes":["checked dist/"]}',
            "  exit /b 1",
            ")",
            'echo {"passed":true,"findings":[],"notes":["all deterministic checks passed"]}',
            "exit /b 0",
          ].join("\r\n"),
        );
      } else {
        fs.writeFileSync(
          stub,
          [
            "#!/bin/sh",
            'case "$*" in',
            '  *fail-repo*) echo \'{"passed":false,"findings":["POLICY_MUTATION_LEAK: secret leaked"],"notes":["checked dist/"]}\'; exit 1 ;;',
            '  *) echo \'{"passed":true,"findings":[],"notes":["all deterministic checks passed"]}\'; exit 0 ;;',
            "esac",
          ].join("\n"),
        );
        fs.chmodSync(stub, 0o755);
      }

      // On Windows, execFile cannot run .cmd directly without cmd.exe unless real .exe; test real binary if present, else skip stub check.
      const realInsi = "D:\\Projects\\watchman\\src-tauri\\binaries\\insi-x86_64-pc-windows-msvc.exe";
      if (process.platform === "win32" && fs.existsSync(realInsi)) {
        const client = new IncordClient({ insi: { binaryPath: realInsi } });
        const emptyRepo = path.join(tmp, "clean-repo");
        fs.mkdirSync(emptyRepo, { recursive: true });
        const report = await client.insi.check(emptyRepo);
        assert.equal(report.passed, true);
        assert.deepEqual(report.findings, []);
      } else if (process.platform !== "win32") {
        const client = new IncordClient({ insi: { binaryPath: stub } });
        const passRep = await client.insi.check("/tmp/ok-repo");
        assert.equal(passRep.passed, true);
        const failRep = await client.insi.check("/tmp/fail-repo");
        assert.equal(failRep.passed, false);
        assert.equal(failRep.findings[0], "POLICY_MUTATION_LEAK: secret leaked");
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
