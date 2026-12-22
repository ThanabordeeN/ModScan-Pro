import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

const { createAutomationManager, ACTION_CATALOG } = require("./automation");
const { createMcpHandler } = require("./mcp");

interface MockReq extends EventEmitter {
  method: string;
  url: string;
  headers: Record<string, string>;
  socket: { remoteAddress: string };
  destroy: jest.Mock;
}

function createMockReq({
  method = "POST",
  url = "/mcp",
  headers = {},
  body = "",
  remoteAddress = "127.0.0.1",
}: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: string;
  remoteAddress?: string;
}): MockReq {
  const req = new EventEmitter() as MockReq;
  req.method = method;
  req.url = url;
  req.headers = headers;
  req.socket = { remoteAddress };
  req.destroy = jest.fn();
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body, "utf8"));
    req.emit("end");
  });
  return req;
}

function createMockRes() {
  let statusCode = 200;
  let headers: Record<string, string> = {};
  const chunks: string[] = [];
  return {
    writeHead(code: number, hdrs?: Record<string, string>) {
      statusCode = code;
      headers = hdrs || {};
    },
    write(chunk: unknown) {
      chunks.push(String(chunk));
    },
    end(chunk?: unknown) {
      if (chunk) chunks.push(String(chunk));
    },
    get status() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get json() {
      return JSON.parse(chunks.join(""));
    },
    get rawBody() {
      return chunks.join("");
    },
  };
}

describe("ModScan MCP Server & API Key Auth", () => {
  it("handles initialize, tools/list, tools/call, and resources/read via createMcpHandler", async () => {
    const dispatchMock = jest.fn().mockResolvedValue({ cardsCount: 4 });
    const mcp = createMcpHandler({
      actionCatalog: ACTION_CATALOG,
      getHealth: () => ({ ok: true, version: "1.4.3", windowCount: 1, authRequired: false }),
      getState: () => ({ ok: true, state: { route: "/read", selectedSlaveId: 1 } }),
      dispatchCommand: dispatchMock,
    });

    const initReply = await mcp.handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(initReply.result.serverInfo.name).toBe("modscan-pro-mcp");
    expect(initReply.result.serverInfo.version).toBe("1.4.3");

    const notifReply = await mcp.handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notifReply).toBeNull();

    const listReply = await mcp.handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const names = listReply.result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain("modscan_get_state");
    expect(names).toContain("modscan_list_profiles");
    expect(names).toContain("modscan_profile_apply");
    expect(names).toContain("modscan_write_execute");

    const writeTool = listReply.result.tools.find((t: { name: string }) => t.name === "modscan_write_execute");
    expect(writeTool.annotations?.destructiveHint).toBe(true);

    const profilesReply = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "modscan_list_profiles", arguments: {} },
    });
    const parsedProfiles = JSON.parse(profilesReply.result.content[0].text);
    expect(parsedProfiles.count).toBe(24);
    expect(parsedProfiles.profiles.some((p: { id: string }) => p.id === "eastron-sdm630")).toBe(true);

    const callReply = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "modscan_profile_apply",
        arguments: { profileId: "eastron-sdm630", slaveId: 1 },
      },
    });
    expect(dispatchMock).toHaveBeenCalledWith(
      "profile.apply",
      { profileId: "eastron-sdm630", slaveId: 1 },
      expect.any(Object),
    );
    expect(callReply.result.isError).toBe(false);

    const resReply = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 5,
      method: "resources/read",
      params: { uri: "modscan://state" },
    });
    expect(resReply.result.contents[0].mimeType).toBe("application/json");
    expect(JSON.parse(resReply.result.contents[0].text).state.selectedSlaveId).toBe(1);
  });

  it("enforces generated API key across HTTP /mcp using Bearer and X-API-Key and persists to disk", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "modscan-mcp-test-"));
    const storagePath = path.join(tempDir, "automation-config.json");

    try {
      const windowManager = new Map();
      const mgr = createAutomationManager({ windowManager, apiToken: null, storagePath, appVersion: "1.4.3" });

      expect(mgr.getAuthConfig().authRequired).toBe(false);

      const generated = mgr.generateApiKey();
      expect(generated.authRequired).toBe(true);
      expect(generated.apiKey).toMatch(/^ms_[a-f0-9]{40}$/);

      // Re-instantiating from same storagePath keeps the persisted key active
      const mgrReloaded = createAutomationManager({ windowManager, apiToken: null, storagePath, appVersion: "1.4.3" });
      expect(mgrReloaded.getAuthConfig().apiKey).toBe(generated.apiKey);

      // Unauthenticated /mcp rejected with 401
      const reqNoAuth = createMockReq({
        method: "POST",
        url: "/mcp",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      const resNoAuth = createMockRes();
      await mgrReloaded.handleHttpRequest(reqNoAuth, resNoAuth);
      expect(resNoAuth.status).toBe(401);

      // X-API-Key accepted on /mcp
      const reqApiKey = createMockReq({
        method: "POST",
        url: "/mcp",
        headers: { "x-api-key": generated.apiKey! },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      });
      const resApiKey = createMockRes();
      await mgrReloaded.handleHttpRequest(reqApiKey, resApiKey);
      expect(resApiKey.status).toBe(200);
      expect(resApiKey.json.result.serverInfo.name).toBe("modscan-pro-mcp");

      // Bearer token accepted on /mcp
      const reqBearer = createMockReq({
        method: "POST",
        url: "/mcp",
        headers: { authorization: `Bearer ${generated.apiKey}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
      });
      const resBearer = createMockRes();
      await mgrReloaded.handleHttpRequest(reqBearer, resBearer);
      expect(resBearer.status).toBe(200);
      expect(resBearer.json.result).toEqual({});

      // Health does not leak key while confirming authRequired & mcpEndpoint
      const reqHealth = createMockReq({ method: "GET", url: "/api/automation/health" });
      const resHealth = createMockRes();
      await mgrReloaded.handleHttpRequest(reqHealth, resHealth);
      expect(resHealth.status).toBe(200);
      expect(resHealth.json.authRequired).toBe(true);
      expect(resHealth.json.mcpEndpoint).toBe("/mcp");
      expect(resHealth.json.apiKey).toBeUndefined();

      // Clear API key restores open localhost access
      const cleared = mgrReloaded.clearApiKey();
      expect(cleared.authRequired).toBe(false);
      mgr.dispose();
      mgrReloaded.dispose();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
