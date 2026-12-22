import { EventEmitter } from "node:events";

const { createAutomationManager, ACTION_CATALOG } = require("./automation");

interface MockReq extends EventEmitter {
  method: string;
  url: string;
  headers: Record<string, string>;
  socket: { remoteAddress: string };
  destroy: jest.Mock;
}

function createMockReq({
  method = "GET",
  url = "/",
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
  const res = {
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
    get bodyText() {
      return chunks.join("");
    },
    get json() {
      return JSON.parse(chunks.join(""));
    },
  };
  return res;
}

describe("AutomationManager", () => {
  test("lists action catalog and reflects state updates", async () => {
    const windowManager = new Map();
    const mgr = createAutomationManager({ windowManager, apiToken: null, appVersion: "1.3.0" });

    mgr.updateState({ route: "/read", polling: true, addressMode: "1-based" });

    const actionsRes = createMockRes();
    await mgr.handleHttpRequest(
      createMockReq({ url: "/api/automation/actions" }),
      actionsRes,
    );
    expect(actionsRes.status).toBe(200);
    expect(actionsRes.json.count).toBe(ACTION_CATALOG.length);

    const stateRes = createMockRes();
    await mgr.handleHttpRequest(
      createMockReq({ url: "/api/automation/state" }),
      stateRes,
    );
    expect(stateRes.status).toBe(200);
    expect(stateRes.json.state).toMatchObject({
      route: "/read",
      polling: true,
      addressMode: "1-based",
    });

    mgr.dispose();
  });

  test("blocks tunneled requests unless Bearer token is configured and valid", async () => {
    const mgrNoToken = createAutomationManager({ windowManager: new Map(), apiToken: null });
    const blockedRes = createMockRes();
    await mgrNoToken.handleHttpRequest(
      createMockReq({ url: "/api/automation/state", headers: { "cf-connecting-ip": "1.2.3.4" } }),
      blockedRes,
    );
    expect(blockedRes.status).toBe(403);
    mgrNoToken.dispose();

    const mgrToken = createAutomationManager({ windowManager: new Map(), apiToken: "secret-123" });
    const unauthRes = createMockRes();
    await mgrToken.handleHttpRequest(createMockReq({ url: "/api/automation/state" }), unauthRes);
    expect(unauthRes.status).toBe(401);

    const authRes = createMockRes();
    await mgrToken.handleHttpRequest(
      createMockReq({
        url: "/api/automation/state",
        headers: { authorization: "Bearer secret-123" },
      }),
      authRes,
    );
    expect(authRes.status).toBe(200);
    mgrToken.dispose();
  });

  test("dispatches command to focused BrowserWindow, resolves RPC, and streams SSE", async () => {
    const sent: { channel: string; msg: { id: string; action: string } }[] = [];
    const fakeWin = {
      isDestroyed: () => false,
      isFocused: () => true,
      webContents: {
        send(channel: string, msg: { id: string; action: string }) {
          sent.push({ channel, msg });
          setTimeout(() => {
            mgr.handleCommandResult({
              id: msg.id,
              ok: true,
              result: { cardId: "c1", polling: true },
            });
          }, 10);
        },
      },
    };
    const windowManager = new Map([["win-1", fakeWin]]);
    const mgr = createAutomationManager({ windowManager, apiToken: null });

    // Subscribe SSE client
    const sseReq = new EventEmitter() as MockReq;
    sseReq.method = "GET";
    sseReq.url = "/api/automation/events";
    sseReq.headers = {};
    sseReq.socket = { remoteAddress: "127.0.0.1" };
    const sseRes = createMockRes();
    await mgr.handleHttpRequest(sseReq, sseRes);

    const cmdRes = createMockRes();
    await mgr.handleHttpRequest(
      createMockReq({
        method: "POST",
        url: "/api/v1/read/start",
        body: "{}",
      }),
      cmdRes,
    );

    expect(sent).toHaveLength(1);
    expect(sent[0].msg.action).toBe("read.start");
    expect(cmdRes.status).toBe(200);
    expect(cmdRes.json).toMatchObject({
      ok: true,
      action: "read.start",
      result: { cardId: "c1", polling: true },
    });
    expect(sseRes.bodyText).toContain("event: command.result");

    sseReq.emit("close");
    mgr.dispose();
  });

  test("rejects unknown actions and malformed JSON safely", async () => {
    const mgr = createAutomationManager({ windowManager: new Map(), apiToken: null });

    const badJsonRes = createMockRes();
    await mgr.handleHttpRequest(
      createMockReq({ method: "POST", url: "/api/automation/command", body: "{not-json" }),
      badJsonRes,
    );
    expect(badJsonRes.status).toBe(400);

    const unknownActionRes = createMockRes();
    await mgr.handleHttpRequest(
      createMockReq({
        method: "POST",
        url: "/api/automation/command",
        body: JSON.stringify({ action: "hack.system" }),
      }),
      unknownActionRes,
    );
    expect(unknownActionRes.status).toBe(400);

    mgr.dispose();
  });
});
