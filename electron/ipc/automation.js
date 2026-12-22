const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createMcpHandler } = require('./mcp');

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB
const DEFAULT_COMMAND_TIMEOUT_MS = 15000;
const MAX_COMMAND_TIMEOUT_MS = 60000;
const HEARTBEAT_INTERVAL_MS = 15000;

const ACTION_CATALOG = [
  { action: 'navigate', rest: 'POST /api/v1/navigate', description: 'Navigate the active window UI to a route', payload: { path: '/scan | /read | /write | /change-address | /topology | /projects | /remote | /diagnostics' } },
  { action: 'ui.setTheme', rest: 'POST /api/v1/ui/theme', description: 'Switch light or dark theme in real time', payload: { theme: 'light | dark' } },
  { action: 'ui.setLanguage', rest: 'POST /api/v1/ui/language', description: 'Switch UI language in real time', payload: { language: 'en | th' } },
  { action: 'demo.set', rest: 'POST /api/v1/demo', description: 'Enable or disable Demo Mode devices', payload: { enabled: 'boolean' } },
  { action: 'connection.set', rest: 'POST /api/v1/connection', description: 'Update Modbus RTU/TCP connection parameters', payload: { type: 'serial | tcp', port: 'string?', baudRate: 'number?', parity: 'none | even | odd?', stopBits: '1 | 2?', dataBits: '7 | 8?', tcpIp: 'string?', tcpPort: 'number?' } },
  { action: 'slave.select', rest: 'POST /api/v1/slave/select', description: 'Select active Slave ID across UI', payload: { slaveId: '1..247' } },
  { action: 'scan.start', rest: 'POST /api/v1/scan/start', description: 'Start device scan and update Scan UI live', payload: { startAddress: 'number?', endAddress: 'number?', timeout: 'number?' } },
  { action: 'scan.cancel', rest: 'POST /api/v1/scan/cancel', description: 'Cancel an active device scan', payload: {} },
  { action: 'read.addCard', rest: 'POST /api/v1/read/add-card', description: 'Add a register polling card to Read & Poll', payload: { name: 'string?', slaveAddress: 'number', functionCode: '1 | 2 | 3 | 4', registerAddress: 'number (0-based or 40001 if 1-based)', quantity: 'number', decodeFormat: 'string?', byteOrder: 'ABCD | CDAB | BADC | DCBA?', scaleFactor: 'number?', scaleOffset: 'number?', unit: 'string?' } },
  { action: 'read.updateCard', rest: 'POST /api/v1/read/update-card', description: 'Update fields on an existing Read & Poll card', payload: { cardId: 'string', updates: 'object' } },
  { action: 'read.removeCard', rest: 'POST /api/v1/read/remove-card', description: 'Remove a Read & Poll card', payload: { cardId: 'string' } },
  { action: 'read.clearCards', rest: 'POST /api/v1/read/clear-cards', description: 'Remove all Read & Poll cards (or all for a Slave ID)', payload: { slaveAddress: 'number?' } },
  { action: 'read.setAddressMode', rest: 'POST /api/v1/read/address-mode', description: 'Switch 0-based vs 1-based (40001) display mode', payload: { mode: '0-based | 1-based' } },
  { action: 'read.setInterval', rest: 'POST /api/v1/read/interval', description: 'Set Read & Poll interval/timeout in ms', payload: { interval: 'number?', timeout: 'number?' } },
  { action: 'read.start', rest: 'POST /api/v1/read/start', description: 'Start live sequential polling', payload: {} },
  { action: 'read.stop', rest: 'POST /api/v1/read/stop', description: 'Stop live sequential polling', payload: {} },
  { action: 'read.exportCsv', rest: 'POST /api/v1/read/export-csv', description: 'Generate CSV snapshot from current Read & Poll values (optionally save to file)', payload: { savePath: 'string?' } },
  { action: 'write.execute', rest: 'POST /api/v1/write', description: 'Write coil/register (FC05/06/15/16) and sync Write UI', payload: { slaveAddress: 'number', functionCode: '5 | 6 | 15 | 16', address: 'number', value: 'number?', coilValue: 'boolean?', values: 'number[]?', coilValues: 'boolean[]?', timeout: 'number?' } },
  { action: 'profile.apply', rest: 'POST /api/v1/profile/apply', description: 'Apply a Device Profile Library template to a Slave ID', payload: { profileId: 'string', slaveId: 'number' } },
  { action: 'alias.setDevice', rest: 'POST /api/v1/alias/device', description: 'Set or update a device alias in Project workspace', payload: { slaveId: 'number', alias: 'string', remark: 'string?' } },
  { action: 'alias.setRegisters', rest: 'POST /api/v1/alias/registers', description: 'Merge register aliases into Project workspace', payload: { aliases: 'Record<string, string>' } },
  { action: 'project.setMeta', rest: 'POST /api/v1/project/meta', description: 'Set project/commissioning metadata (companyName, documentNumber, customerName, engineerName)', payload: { companyName: 'string?', documentNumber: 'string?', customerName: 'string?', engineerName: 'string?', projectName: 'string?' } },
  { action: 'project.exportXlsx', rest: 'POST /api/v1/project/export-xlsx', description: 'Generate 4-sheet Excel (.xlsx) commissioning checkout workbook (returns base64 or saves to savePath)', payload: { savePath: 'string?' } },
  { action: 'project.exportReport', rest: 'POST /api/v1/project/export-report', description: 'Generate commissioning handover report (html or csv)', payload: { format: 'html | csv?', savePath: 'string?' } },
  { action: 'snapshot.capture', rest: 'POST /api/v1/snapshot/capture', description: 'Capture a diagnostic snapshot and sync Diagnostics UI', payload: { label: 'string?' } },
];

const REST_ALIAS_MAP = new Map(
  ACTION_CATALOG.map((item) => [item.rest.replace(/^POST\s+/, ''), item.action]),
);

const VALID_ACTIONS = new Set(ACTION_CATALOG.map((item) => item.action));

function isLoopbackAddress(remoteAddress) {
  if (!remoteAddress) return true;
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

function isTunnelRequest(req) {
  const h = req.headers || {};
  return Boolean(h['cf-connecting-ip'] || h['cf-ray'] || h['x-forwarded-host']);
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': 'http://127.0.0.1',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  });
  res.end(JSON.stringify(data));
}

function createAutomationManager({
  windowManager,
  logger,
  apiToken = process.env.MODSCAN_API_TOKEN || process.env.MODSCAN_API_KEY || null,
  appVersion = '1.4.4',
  port = Number(process.env.MODSCAN_PORT) || 3456,
  storagePath = null,
  getStoragePath = null,
}) {
  const envLocked = Boolean(apiToken);
  let resolvedStoragePath = storagePath;
  let storedApiKey = null;

  function loadStoredApiKey() {
    if (envLocked) return;
    if (!resolvedStoragePath && typeof getStoragePath === 'function') {
      try {
        resolvedStoragePath = getStoragePath();
      } catch {
        return;
      }
    }
    if (!resolvedStoragePath) return;
    try {
      if (fs.existsSync(resolvedStoragePath)) {
        const parsed = JSON.parse(fs.readFileSync(resolvedStoragePath, 'utf8'));
        if (parsed && typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
          storedApiKey = parsed.apiKey.trim();
        }
      }
    } catch {
      /* ignore corrupt config */
    }
  }

  function saveStoredApiKey(nextKey) {
    if (!resolvedStoragePath && typeof getStoragePath === 'function') {
      try {
        resolvedStoragePath = getStoragePath();
      } catch {
        return;
      }
    }
    if (!resolvedStoragePath) return;
    try {
      fs.mkdirSync(path.dirname(resolvedStoragePath), { recursive: true });
      fs.writeFileSync(
        resolvedStoragePath,
        JSON.stringify({ apiKey: nextKey || null }, null, 2),
        'utf8',
      );
    } catch (err) {
      if (logger) logger.error('Failed to persist automation API key:', err);
    }
  }

  function activeToken() {
    return envLocked ? apiToken : storedApiKey;
  }

  function getAuthConfig() {
    const active = activeToken();
    const masked =
      active && active.length > 10
        ? `${active.slice(0, 6)}••••••${active.slice(-4)}`
        : active
          ? '••••••••'
          : null;
    return {
      authRequired: Boolean(active),
      envLocked,
      apiKey: envLocked ? null : active,
      maskedKey: masked,
      port,
      mcpUrl: `http://127.0.0.1:${port}/mcp`,
    };
  }

  function generateApiKey() {
    if (envLocked) return getAuthConfig();
    storedApiKey = `ms_${crypto.randomBytes(20).toString('hex')}`;
    saveStoredApiKey(storedApiKey);
    return getAuthConfig();
  }

  function clearApiKey() {
    if (envLocked) return getAuthConfig();
    storedApiKey = null;
    saveStoredApiKey(null);
    return getAuthConfig();
  }

  loadStoredApiKey();
  let latestState = {
    route: '/',
    demoMode: false,
    connection: null,
    isConnectionReady: false,
    isScanning: false,
    scanProgress: 0,
    scannedDevices: [],
    selectedSlaveId: 1,
    addressMode: '0-based',
    cards: [],
    polling: false,
    latestReadRows: [],
    snapshotsCount: 0,
  };
  let stateUpdatedAt = null;
  const sseClients = new Set();
  const pendingCommands = new Map();

  function broadcastSse(eventName, data) {
    if (sseClients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of Array.from(sseClients)) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function isAuthorized(req) {
    const headers = req.headers || {};
    const remoteAddr = req.socket?.remoteAddress;
    const remoteOrTunneled = isTunnelRequest(req) || !isLoopbackAddress(remoteAddr);
    const active = activeToken();

    if (active) {
      const auth = headers.authorization || '';
      const bearerToken = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      const headerKey = typeof headers['x-api-key'] === 'string' ? headers['x-api-key'].trim() : '';
      const candidate = bearerToken || headerKey;
      return {
        ok: timingSafeEqualStr(candidate, active),
        status: 401,
        error: 'Missing or invalid Bearer token / X-API-Key',
      };
    }

    if (remoteOrTunneled) {
      return {
        ok: false,
        status: 403,
        error: 'Automation API requires localhost access unless an API key or MODSCAN_API_TOKEN is configured',
      };
    }

    return { ok: true };
  }

  function pickTargetWindow(requestedWindowId) {
    if (!windowManager || windowManager.size === 0) return null;
    if (requestedWindowId && windowManager.has(requestedWindowId)) {
      const w = windowManager.get(requestedWindowId);
      if (w && !w.isDestroyed()) return { windowId: requestedWindowId, win: w };
    }
    for (const [id, win] of windowManager.entries()) {
      if (win && !win.isDestroyed() && typeof win.isFocused === 'function' && win.isFocused()) {
        return { windowId: id, win };
      }
    }
    for (const [id, win] of windowManager.entries()) {
      if (win && !win.isDestroyed()) return { windowId: id, win };
    }
    return null;
  }

  function dispatchCommand(action, payload = {}, options = {}) {
    if (!VALID_ACTIONS.has(action)) {
      return Promise.reject(Object.assign(new Error(`Unknown automation action: ${action}`), { statusCode: 400 }));
    }
    const target = pickTargetWindow(options.windowId);
    if (!target) {
      return Promise.reject(Object.assign(new Error('No active desktop window available'), { statusCode: 503 }));
    }

    const timeoutMs = Math.min(
      MAX_COMMAND_TIMEOUT_MS,
      Math.max(500, Number(options.timeoutMs) || DEFAULT_COMMAND_TIMEOUT_MS),
    );
    const id = crypto.randomUUID();

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingCommands.delete(id);
        reject(Object.assign(new Error(`Automation command timed out after ${timeoutMs}ms`), { statusCode: 504 }));
      }, timeoutMs);

      pendingCommands.set(id, { resolve, reject, timer, action });

      try {
        target.win.webContents.send('automation:command', {
          id,
          action,
          payload: payload && typeof payload === 'object' ? payload : {},
        });
      } catch (err) {
        clearTimeout(timer);
        pendingCommands.delete(id);
        reject(Object.assign(new Error(err.message || 'Failed to send command to UI'), { statusCode: 500 }));
      }
    });
  }

  function handleCommandResult(message) {
    if (!message || !message.id) return;
    const pending = pendingCommands.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingCommands.delete(message.id);

    broadcastSse('command.result', {
      id: message.id,
      action: pending.action,
      ok: Boolean(message.ok),
      result: message.result ?? null,
      error: message.error ?? null,
      timestamp: new Date().toISOString(),
    });

    if (message.ok) {
      pending.resolve(message.result ?? {});
    } else {
      pending.reject(Object.assign(new Error(message.error || 'Command execution failed'), { statusCode: 400 }));
    }
  }

  function updateState(nextState) {
    if (!nextState || typeof nextState !== 'object') return;
    latestState = { ...latestState, ...nextState };
    stateUpdatedAt = new Date().toISOString();
    broadcastSse('state', { state: latestState, updatedAt: stateUpdatedAt });
  }

  function emitEvent(eventName, data) {
    if (!eventName) return;
    broadcastSse(eventName, { data, timestamp: new Date().toISOString() });
  }

  function saveOutput(filePath, content, encoding = 'utf8') {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { success: false, error: 'Invalid savePath' };
    }
    const resolved = path.resolve(filePath.trim());
    const dir = path.dirname(resolved);
    fs.mkdirSync(dir, { recursive: true });
    const data = encoding === 'base64' ? Buffer.from(String(content), 'base64') : String(content);
    fs.writeFileSync(resolved, data);
    return { success: true, filePath: resolved, bytes: Buffer.byteLength(data) };
  }

  function getHealthSummary() {
    return {
      ok: true,
      version: appVersion,
      clients: sseClients.size,
      windowCount: windowManager ? windowManager.size : 0,
      authRequired: Boolean(activeToken()),
      mcpEndpoint: '/mcp',
    };
  }

  const mcpHandler = createMcpHandler({
    actionCatalog: ACTION_CATALOG,
    getHealth: () => getHealthSummary(),
    getState: () => ({ ok: true, updatedAt: stateUpdatedAt, state: latestState }),
    dispatchCommand,
  });

  async function handleHttpRequest(req, res) {
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0];

    const isMcpRoute = pathname === '/mcp' || pathname === '/api/mcp';
    if (!pathname.startsWith('/api/automation') && !pathname.startsWith('/api/v1/') && !isMcpRoute) {
      return false;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': 'http://127.0.0.1',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
      });
      res.end();
      return true;
    }

    if (pathname === '/api/automation/health' && req.method === 'GET') {
      sendJson(res, 200, getHealthSummary());
      return true;
    }

    const auth = isAuthorized(req);
    if (!auth.ok) {
      sendJson(res, auth.status, { ok: false, error: auth.error });
      return true;
    }

    if (isMcpRoute) {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'MCP HTTP endpoint accepts POST JSON-RPC 2.0 requests' });
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const reply = await mcpHandler.handleMessage(body);
        if (reply === null) {
          res.writeHead(202, {
            'Access-Control-Allow-Origin': 'http://127.0.0.1',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
          });
          res.end();
        } else {
          sendJson(res, 200, reply);
        }
      } catch (err) {
        sendJson(res, err.statusCode || 400, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: err.message || 'Invalid JSON payload' },
        });
      }
      return true;
    }

    if (pathname === '/api/automation/actions' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, count: ACTION_CATALOG.length, actions: ACTION_CATALOG });
      return true;
    }

    if (pathname === '/api/automation/state' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, updatedAt: stateUpdatedAt, state: latestState });
      return true;
    }

    if (pathname === '/api/automation/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': 'http://127.0.0.1',
      });
      res.write(`event: state\ndata: ${JSON.stringify({ state: latestState, updatedAt: stateUpdatedAt })}\n\n`);
      sseClients.add(res);

      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(heartbeat);
          sseClients.delete(res);
        }
      }, HEARTBEAT_INTERVAL_MS);

      req.on('close', () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
      });
      return true;
    }

    const mappedAction = REST_ALIAS_MAP.get(pathname);
    if ((pathname === '/api/automation/command' || mappedAction) && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const action = mappedAction || body.action;
        const payload = mappedAction ? (body.payload ?? body) : (body.payload ?? {});
        const result = await dispatchCommand(action, payload, {
          windowId: body.windowId,
          timeoutMs: body.timeoutMs,
        });
        sendJson(res, 200, { ok: true, action, result, state: latestState });
      } catch (err) {
        const status = err.statusCode || 500;
        if (logger && status >= 500) logger.error('Automation command error:', err);
        sendJson(res, status, { ok: false, error: err.message || 'Command failed' });
      }
      return true;
    }

    sendJson(res, 404, { ok: false, error: 'Unknown automation endpoint' });
    return true;
  }

  function registerIpc(ipcMain) {
    loadStoredApiKey();
    ipcMain.on('automation:sync-state', (_event, state) => updateState(state));
    ipcMain.on('automation:emit-event', (_event, packet) => {
      if (packet && packet.eventName) emitEvent(packet.eventName, packet.data);
    });
    ipcMain.on('automation:command-result', (_event, message) => handleCommandResult(message));
    ipcMain.handle('automation:save-output', async (_event, { filePath, content, encoding }) => {
      try {
        return saveOutput(filePath, content, encoding);
      } catch (err) {
        return { success: false, error: err.message };
      }
    });
    ipcMain.handle('automation:get-auth-config', async () => getAuthConfig());
    ipcMain.handle('automation:generate-api-key', async () => generateApiKey());
    ipcMain.handle('automation:clear-api-key', async () => clearApiKey());
  }

  function dispose() {
    for (const pending of pendingCommands.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Automation manager disposed'));
    }
    pendingCommands.clear();
    for (const res of Array.from(sseClients)) {
      try { res.end(); } catch { /* ignore */ }
    }
    sseClients.clear();
  }

  return {
    handleHttpRequest,
    registerIpc,
    updateState,
    emitEvent,
    handleCommandResult,
    dispatchCommand,
    getAuthConfig,
    generateApiKey,
    clearApiKey,
    dispose,
    getLatestState: () => latestState,
  };
}

module.exports = {
  createAutomationManager,
  ACTION_CATALOG,
};
