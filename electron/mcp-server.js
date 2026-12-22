#!/usr/bin/env node
/**
 * ModScan Pro — Standalone stdio MCP Server
 * Connects Claude Desktop, Cursor, Antigravity, VS Code, etc. to a running
 * ModScan Pro instance over http://127.0.0.1:3456 (or MODSCAN_URL).
 */

const readline = require("readline");
const { ACTION_CATALOG } = require("./ipc/automation");
const { createMcpHandler } = require("./ipc/mcp");

const BASE_URL = (process.env.MODSCAN_URL || `http://127.0.0.1:${process.env.MODSCAN_PORT || 3456}`).replace(/\/+$/, "");
const API_KEY = process.env.MODSCAN_API_KEY || process.env.MODSCAN_API_TOKEN || "";

function buildHeaders(hasBody = false) {
  const headers = {};
  if (hasBody) headers["Content-Type"] = "application/json";
  if (API_KEY) {
    headers.Authorization = `Bearer ${API_KEY}`;
    headers["X-API-Key"] = API_KEY;
  }
  return headers;
}

async function requestJson(pathname, method = "GET", body = null) {
  let res;
  try {
    res = await fetch(`${BASE_URL}${pathname}`, {
      method,
      headers: buildHeaders(body !== null),
      body: body !== null ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(
      `Cannot reach ModScan Pro at ${BASE_URL}. Launch ModScan Pro desktop app first (${err.message}).`,
    );
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail = data?.error || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Authentication failed (${detail}). Set MODSCAN_API_KEY in your MCP server env.`);
    }
    throw new Error(detail);
  }
  return data;
}

const mcp = createMcpHandler({
  actionCatalog: ACTION_CATALOG,
  getHealth: () => requestJson("/api/automation/health"),
  getState: () => requestJson("/api/automation/state"),
  dispatchCommand: (action, payload, options = {}) =>
    requestJson("/api/automation/command", "POST", {
      action,
      payload,
      ...(options.windowId ? { windowId: options.windowId } : {}),
      ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    }),
});

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        }) + "\n",
      );
      continue;
    }

    try {
      const reply = await mcp.handleMessage(parsed);
      if (reply !== null) {
        process.stdout.write(JSON.stringify(reply) + "\n");
      }
    } catch (err) {
      process.stderr.write(`[modscan-mcp] error: ${err.message}\n`);
    }
  }
}

main().catch((err) => {
  process.stderr.write(`[modscan-mcp] fatal: ${err.message}\n`);
  process.exit(1);
});
