const ModbusRTU = require('modbus-serial');
const {
  connectClient,
  getErrorMessage,
  extractExceptionInfo,
  bufferToHex,
  concatUint8Arrays,
  isTransportError,
  diagnoseFrameFailure,
} = require('./modbus-helpers');
const { diagnosticService } = require('./diagnostic');

/**
 * Coalesces strictly contiguous cards belonging to the same Slave + FC
 * so RS-485 polls avoid extra round trips without touching unmapped gap registers.
 */
function coalescePollGroups(cards, options = {}) {
  const maxSpan = options.maxSpan || 40;
  if (!Array.isArray(cards) || cards.length === 0) return [];

  const groups = [];
  const sorted = [...cards].sort((a, b) => {
    if (a.slaveAddress !== b.slaveAddress) return a.slaveAddress - b.slaveAddress;
    if (a.functionCode !== b.functionCode) return a.functionCode - b.functionCode;
    return a.registerAddress - b.registerAddress;
  });

  for (const card of sorted) {
    const qty = Number(card.quantity) || 1;
    const end = card.registerAddress + qty;
    const last = groups[groups.length - 1];
    if (
      last &&
      last.slaveAddress === card.slaveAddress &&
      last.functionCode === card.functionCode &&
      card.registerAddress <= last.end &&
      Math.max(last.end, end) - last.start <= maxSpan
    ) {
      last.end = Math.max(last.end, end);
      last.cards.push(card);
    } else {
      groups.push({
        slaveAddress: card.slaveAddress,
        functionCode: card.functionCode,
        start: card.registerAddress,
        end,
        cards: [card],
      });
    }
  }
  return groups;
}

/**
 * ModbusQueue - Persistent Keep-Alive sequential polling queue with frame telemetry.
 */
class ModbusQueue {
  constructor() {
    this.cards = [];
    this.connectionConfig = null;
    this.interval = 1000;
    this.timeout = 1000;
    this.turnaroundDelayMs = 0;
    this.running = false;
    this.loopTimer = null;
    this.cardResults = {};
    this.client = null;
    this.connectedConfigKey = null;
    this.frameLog = [];
    this.stats = {
      totalRequests: 0,
      successCount: 0,
      timeoutCount: 0,
      exceptionCount: 0,
      errorCount: 0,
      keepAliveReuses: 0,
      reconnectCount: 0,
      coalescedSaves: 0,
      bySlave: {},
    };
  }

  _getConfigKey(cfg) {
    if (!cfg) return null;
    return JSON.stringify({
      type: cfg.type,
      port: cfg.port || '',
      baudRate: cfg.baudRate || 9600,
      dataBits: cfg.dataBits || 8,
      stopBits: cfg.stopBits || 1,
      parity: cfg.parity || 'none',
      tcpIp: cfg.tcpIp || '',
      tcpPort: cfg.tcpPort || 502,
    });
  }

  async _closeClient() {
    if (!this.client) return;
    const closing = this.client;
    this.client = null;
    this.connectedConfigKey = null;
    try {
      await closing.close(() => {});
    } catch { /* ignore close error */ }
  }

  async _ensureClient() {
    const nextKey = this._getConfigKey(this.connectionConfig);
    if (
      this.client &&
      this.connectedConfigKey === nextKey &&
      this.client.isOpen !== false
    ) {
      this.stats.keepAliveReuses += 1;
      if (typeof this.client.setTimeout === 'function') {
        this.client.setTimeout(this.timeout);
      }
      return this.client;
    }

    if (this.client) {
      await this._closeClient();
    }

    const client = new ModbusRTU();
    client._debugEnabled = true;
    await connectClient(client, this.connectionConfig);
    client.setTimeout(this.timeout);
    this.client = client;
    this.connectedConfigKey = nextKey;
    return client;
  }

  start(config) {
    this.stop();

    this.cards = config.cards || [];
    this.connectionConfig = config.connectionConfig;
    this.interval = config.interval || 1000;
    this.timeout = config.timeout || 1000;
    this.turnaroundDelayMs =
      typeof config.turnaroundDelayMs === 'number'
        ? Math.max(0, config.turnaroundDelayMs)
        : config.connectionConfig?.type === 'serial'
          ? 15
          : 0;
    this.running = true;
    this.cardResults = {};
    this.frameLog = [];
    this.stats = {
      totalRequests: 0,
      successCount: 0,
      timeoutCount: 0,
      exceptionCount: 0,
      errorCount: 0,
      keepAliveReuses: 0,
      reconnectCount: 0,
      coalescedSaves: 0,
      bySlave: {},
    };

    for (const card of this.cards) {
      this.cardResults[card.cardId] = { success: false, data: null, error: null, lastUpdated: null };
    }

    this._scheduleLoop();
  }

  stop() {
    this.running = false;
    if (this.loopTimer) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    this._closeClient();
  }

  update(config) {
    if (config.cards) {
      this.cards = config.cards;
      for (const card of this.cards) {
        if (!this.cardResults[card.cardId]) {
          this.cardResults[card.cardId] = { success: false, data: null, error: null, lastUpdated: null };
        }
      }
      const cardIds = new Set(this.cards.map(c => c.cardId));
      for (const id of Object.keys(this.cardResults)) {
        if (!cardIds.has(id)) {
          delete this.cardResults[id];
        }
      }
    }
    if (config.interval !== undefined) this.interval = config.interval;
    if (config.timeout !== undefined) this.timeout = config.timeout;
    if (config.turnaroundDelayMs !== undefined) this.turnaroundDelayMs = config.turnaroundDelayMs;
    if (config.connectionConfig) this.connectionConfig = config.connectionConfig;
  }

  getStatus() {
    return {
      running: this.running,
      interval: this.interval,
      cards: this.cards,
      results: { ...this.cardResults },
      stats: {
        ...this.stats,
        bySlave: { ...this.stats.bySlave },
      },
      recentFrames: [...this.frameLog],
    };
  }

  _recordFrame({ slaveId, functionCode, address, quantity, latencyMs, ok, txBytes, rxBytes, error, isException, exceptionCode }) {
    const txHex = bufferToHex(txBytes);
    const rxHex = Array.isArray(rxBytes) ? bufferToHex(concatUint8Arrays(rxBytes)) : bufferToHex(rxBytes);
    const entry = {
      id: `${Date.now()}-${this.stats.totalRequests}`,
      timestamp: new Date().toISOString(),
      slaveId,
      functionCode,
      address,
      quantity,
      latencyMs,
      ok,
      txHex,
      rxHex,
      error: error || null,
      isException: Boolean(isException),
      exceptionCode: exceptionCode ?? null,
      diagnosisHint: diagnoseFrameFailure({ ok, error, txHex, rxHex, isException, exceptionCode }),
    };
    this.frameLog.unshift(entry);
    if (this.frameLog.length > 100) this.frameLog.length = 100;
    try {
      diagnosticService.logFrame(entry);
    } catch { /* optional in isolated unit tests */ }
  }

  _recordSlaveSample(slaveId, ok, latencyMs, errMsg, isException) {
    const key = String(slaveId);
    const entry = this.stats.bySlave[key] || {
      slaveId,
      requests: 0,
      successes: 0,
      timeouts: 0,
      exceptions: 0,
      errors: 0,
      minLatencyMs: null,
      maxLatencyMs: null,
      totalLatencyMs: 0,
      avgLatencyMs: null,
      lastError: null,
    };
    this.stats.totalRequests += 1;
    entry.requests += 1;
    if (ok) {
      this.stats.successCount += 1;
      entry.successes += 1;
      if (typeof latencyMs === 'number' && latencyMs >= 0) {
        entry.totalLatencyMs += latencyMs;
        entry.minLatencyMs = entry.minLatencyMs === null ? latencyMs : Math.min(entry.minLatencyMs, latencyMs);
        entry.maxLatencyMs = entry.maxLatencyMs === null ? latencyMs : Math.max(entry.maxLatencyMs, latencyMs);
        entry.avgLatencyMs = Number((entry.totalLatencyMs / entry.successes).toFixed(1));
      }
    } else {
      const isTimeout = /timeout|timed out/i.test(errMsg || '');
      this.stats.errorCount += 1;
      entry.errors += 1;
      entry.lastError = errMsg || 'Unknown error';
      if (isTimeout) {
        this.stats.timeoutCount += 1;
        entry.timeouts += 1;
      }
      if (isException) {
        this.stats.exceptionCount += 1;
        entry.exceptions += 1;
      }
    }
    this.stats.bySlave[key] = entry;
  }

  _scheduleLoop() {
    if (!this.running) return;
    this._pollAll()
      .then(() => {
        if (this.running) {
          this.loopTimer = setTimeout(() => this._scheduleLoop(), this.interval);
        }
      })
      .catch((err) => {
        console.error('ModbusQueue polling loop terminated due to an unexpected error:', err);
        this.running = false;
      });
  }

  async _readRange(client, slaveAddress, functionCode, address, quantity) {
    client.setID(slaveAddress);
    switch (functionCode) {
      case 1: {
        const result = await client.readCoils(address, quantity);
        return { data: result.data.map(v => v ? 1 : 0), request: result.request, responses: result.responses };
      }
      case 2: {
        const result = await client.readDiscreteInputs(address, quantity);
        return { data: result.data.map(v => v ? 1 : 0), request: result.request, responses: result.responses };
      }
      case 3: {
        const result = await client.readHoldingRegisters(address, quantity);
        return { data: result.data, request: result.request, responses: result.responses };
      }
      case 4: {
        const result = await client.readInputRegisters(address, quantity);
        return { data: result.data, request: result.request, responses: result.responses };
      }
      default:
        throw new Error(`Unsupported function code: ${functionCode}`);
    }
  }

  async _pollSingleCard(client, card) {
    const reqStartTime = Date.now();
    try {
      const res = await this._readRange(
        client,
        card.slaveAddress,
        card.functionCode,
        card.registerAddress,
        card.quantity,
      );
      const latencyMs = Date.now() - reqStartTime;
      this._recordSlaveSample(card.slaveAddress, true, latencyMs, null, false);
      this._recordFrame({
        slaveId: card.slaveAddress,
        functionCode: card.functionCode,
        address: card.registerAddress,
        quantity: card.quantity,
        latencyMs,
        ok: true,
        txBytes: res.request,
        rxBytes: res.responses,
      });
      this.cardResults[card.cardId] = {
        success: true,
        data: res.data,
        error: null,
        lastUpdated: new Date().toISOString(),
        latencyMs,
      };
    } catch (error) {
      const latencyMs = Date.now() - reqStartTime;
      const excInfo = extractExceptionInfo(error, card.functionCode);
      const errMsg = getErrorMessage(error);
      this._recordSlaveSample(card.slaveAddress, false, latencyMs, errMsg, excInfo.isException);
      this._recordFrame({
        slaveId: card.slaveAddress,
        functionCode: card.functionCode,
        address: card.registerAddress,
        quantity: card.quantity,
        latencyMs,
        ok: false,
        txBytes: error?.modbusRequest,
        rxBytes: error?.modbusResponses,
        error: errMsg,
        isException: excInfo.isException,
        exceptionCode: excInfo.exceptionCode,
      });
      this.cardResults[card.cardId] = {
        success: false,
        data: null,
        error: errMsg,
        lastUpdated: new Date().toISOString(),
        latencyMs,
        exceptionCode: excInfo.exceptionCode,
        exceptionName: excInfo.exceptionName,
        isException: excInfo.isException,
      };
      if (isTransportError(error)) {
        this.stats.reconnectCount += 1;
        await this._closeClient();
      }
    }
  }

  async _pollAll() {
    if (!this.connectionConfig || this.cards.length === 0) return;

    let client;
    try {
      client = await this._ensureClient();
    } catch (error) {
      await this._closeClient();
      const errorMsg = getErrorMessage(error);
      const now = new Date().toISOString();
      for (const card of this.cards) {
        this.cardResults[card.cardId] = {
          success: false,
          data: null,
          error: errorMsg,
          lastUpdated: now,
        };
      }
      return;
    }

    const groups = coalescePollGroups(this.cards);

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      if (!this.running) break;
      if (gIdx > 0 && this.turnaroundDelayMs > 0) {
        await new Promise((r) => setTimeout(r, this.turnaroundDelayMs));
      }

      // Ensure connection is still open after a transport drop on an earlier card
      if (!this.client) {
        try {
          client = await this._ensureClient();
        } catch (connErr) {
          const errMsg = getErrorMessage(connErr);
          const now = new Date().toISOString();
          for (const card of groups[gIdx].cards) {
            this.cardResults[card.cardId] = { success: false, data: null, error: errMsg, lastUpdated: now };
          }
          continue;
        }
      }

      const group = groups[gIdx];
      if (group.cards.length === 1) {
        await this._pollSingleCard(client, group.cards[0]);
        continue;
      }

      // Coalesced contiguous read for multiple cards sharing the same Slave + FC
      const span = group.end - group.start;
      const reqStartTime = Date.now();
      try {
        const res = await this._readRange(client, group.slaveAddress, group.functionCode, group.start, span);
        const latencyMs = Date.now() - reqStartTime;
        const now = new Date().toISOString();
        this.stats.coalescedSaves += group.cards.length - 1;
        this._recordSlaveSample(group.slaveAddress, true, latencyMs, null, false);
        this._recordFrame({
          slaveId: group.slaveAddress,
          functionCode: group.functionCode,
          address: group.start,
          quantity: span,
          latencyMs,
          ok: true,
          txBytes: res.request,
          rxBytes: res.responses,
        });
        for (const card of group.cards) {
          const offset = card.registerAddress - group.start;
          const slice = res.data.slice(offset, offset + (Number(card.quantity) || 1));
          this.cardResults[card.cardId] = {
            success: true,
            data: slice,
            error: null,
            lastUpdated: now,
            latencyMs,
          };
        }
      } catch (error) {
        const excInfo = extractExceptionInfo(error, group.functionCode);
        if (excInfo.isException && excInfo.exceptionCode === 2) {
          // Strict PLC rejected combined range; fall back per card cleanly
          for (const card of group.cards) {
            await this._pollSingleCard(client, card);
          }
          continue;
        }
        const latencyMs = Date.now() - reqStartTime;
        const errMsg = getErrorMessage(error);
        const now = new Date().toISOString();
        this._recordSlaveSample(group.slaveAddress, false, latencyMs, errMsg, excInfo.isException);
        this._recordFrame({
          slaveId: group.slaveAddress,
          functionCode: group.functionCode,
          address: group.start,
          quantity: span,
          latencyMs,
          ok: false,
          txBytes: error?.modbusRequest,
          rxBytes: error?.modbusResponses,
          error: errMsg,
          isException: excInfo.isException,
          exceptionCode: excInfo.exceptionCode,
        });
        for (const card of group.cards) {
          this.cardResults[card.cardId] = {
            success: false,
            data: null,
            error: errMsg,
            lastUpdated: now,
            latencyMs,
            exceptionCode: excInfo.exceptionCode,
            exceptionName: excInfo.exceptionName,
            isException: excInfo.isException,
          };
        }
        if (isTransportError(error)) {
          this.stats.reconnectCount += 1;
          await this._closeClient();
        }
      }
    }
  }
}

module.exports = { ModbusQueue, coalescePollGroups };
