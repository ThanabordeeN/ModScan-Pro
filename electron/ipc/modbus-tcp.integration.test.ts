/**
 * Real Modbus TCP Simulator Integration Tests
 *
 * Uses modbus-serial's ServerTCP to simulate multi-slave Modbus TCP devices
 * on localhost (no physical hardware required) and verifies the full pipeline:
 * Scan -> Read (FC01-04) -> Write (FC05/06/15/16) -> Sequential Queue Polling ->
 * Decode & Scaling -> Device Profiles -> Register Map CSV -> Commissioning Report ->
 * Diagnostic Snapshots.
 */

import net from 'net';
import { decodeRegisters } from '@/lib/modbus-decoder';
import { applyScaling } from '@/types/dashboard';
import { getDeviceProfileById, buildWorkspaceFromProfile } from '@/lib/device-profiles';
import { exportRegisterMapCsv, importRegisterMapCsv } from '@/lib/register-map';
import { buildCommissioningReportData, renderCommissioningReportHtml } from '@/lib/commissioning-report';
import { captureDiagnosticSnapshot, compareSessionSnapshots } from '@/lib/session-recorder';

jest.mock('electron', () => ({
  app: { getVersion: () => '1.2.0', getPath: () => '/tmp' },
  dialog: {},
  ipcMain: { handle: jest.fn(), on: jest.fn() },
}));

const ModbusRTU = require('modbus-serial');
const { ModbusService, ModbusQueue } = require('./modbus');
const { diagnosticService } = require('./diagnostic');

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('Modbus TCP Simulator End-to-End Integration', () => {
  let simPort: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;

  // Simulated device memory per unitID (1 and 2 online; 3 offline)
  const holdingRegs: Record<number, number[]> = {
    1: [2305, 5000, 0x4366, 0x6666, 100, 200, 300, 400], // reg0=230.5V (x0.1), reg2..3=230.4f32
    2: [420, 85, 0, 0, 0, 0, 0, 0],
  };
  const inputRegs: Record<number, number[]> = {
    1: [0x4366, 0x6666, 0, 0, 0, 0, 0x4120, 0x0000], // Float32 ABCD: 230.4V at 0, 10.0A at 6
    2: [1234, 5678, 0, 0, 0, 0, 0, 0],
  };
  const coils: Record<number, boolean[]> = {
    1: [true, false, true, false, false, false, false, false],
    2: [false, false, false, false, false, false, false, false],
  };
  const discretes: Record<number, boolean[]> = {
    1: [false, true, true, false, false, false, false, false],
    2: [true, false, false, false, false, false, false, false],
  };

  let offlineUnitIds = new Set<number>([3]);

  beforeAll(async () => {
    simPort = await getFreePort();

    const vector = {
      getHoldingRegister(addr: number, unitID: number) {
        if (offlineUnitIds.has(unitID) || !holdingRegs[unitID]) {
          return Promise.reject({ modbusErrorCode: 0x0b });
        }
        if (addr === 999) {
          return Promise.reject({ modbusErrorCode: 0x02 });
        }
        return holdingRegs[unitID][addr] ?? 0;
      },
      getInputRegister(addr: number, unitID: number) {
        if (offlineUnitIds.has(unitID) || !inputRegs[unitID]) {
          return Promise.reject({ modbusErrorCode: 0x0b });
        }
        return inputRegs[unitID][addr] ?? 0;
      },
      getCoil(addr: number, unitID: number) {
        if (offlineUnitIds.has(unitID) || !coils[unitID]) {
          return Promise.reject({ modbusErrorCode: 0x0b });
        }
        return Boolean(coils[unitID][addr]);
      },
      getDiscreteInput(addr: number, unitID: number) {
        if (offlineUnitIds.has(unitID) || !discretes[unitID]) {
          return Promise.reject({ modbusErrorCode: 0x0b });
        }
        return Boolean(discretes[unitID][addr]);
      },
      setRegister(addr: number, value: number, unitID: number) {
        if (offlineUnitIds.has(unitID) || !holdingRegs[unitID]) {
          return Promise.reject({ modbusErrorCode: 0x0b });
        }
        holdingRegs[unitID][addr] = value;
      },
      setCoil(addr: number, value: boolean, unitID: number) {
        if (offlineUnitIds.has(unitID) || !coils[unitID]) {
          return Promise.reject({ modbusErrorCode: 0x0b });
        }
        coils[unitID][addr] = Boolean(value);
      },
    };

    await new Promise<void>((resolve, reject) => {
      server = new ModbusRTU.ServerTCP(vector, {
        host: '127.0.0.1',
        port: simPort,
        unitID: 255,
      });
      server.on('initialized', () => resolve());
      server.on('serverError', (err: Error) => reject(err));
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  const tcpConn = () => ({
    type: 'tcp' as const,
    tcpIp: '127.0.0.1',
    tcpPort: simPort,
  });

  test('scans simulated Modbus TCP bus and discovers active Slave IDs 1 and 2 only', async () => {
    const scanRes = await ModbusService.scan({
      ...tcpConn(),
      startAddress: 1,
      endAddress: 3,
      timeout: 300,
    });

    expect(scanRes.success).toBe(true);
    expect(scanRes.devices.map((d: { address: number }) => d.address)).toEqual([1, 2]);
    expect(scanRes.devices[0].responseTime).toBeGreaterThanOrEqual(0);
  });

  test('reads FC01, FC02, FC03, and FC04 from simulated Slave 1 and decodes/scales values', async () => {
    const fc01 = await ModbusService.read({
      ...tcpConn(),
      slaveAddress: 1,
      functionCode: 1,
      registerAddress: 0,
      quantity: 4,
      timeout: 500,
    });
    expect(fc01.success).toBe(true);
    expect(fc01.data.slice(0, 4)).toEqual([1, 0, 1, 0]);

    const fc02 = await ModbusService.read({
      ...tcpConn(),
      slaveAddress: 1,
      functionCode: 2,
      registerAddress: 0,
      quantity: 4,
      timeout: 500,
    });
    expect(fc02.success).toBe(true);
    expect(fc02.data.slice(0, 4)).toEqual([0, 1, 1, 0]);

    const fc03 = await ModbusService.read({
      ...tcpConn(),
      slaveAddress: 1,
      functionCode: 3,
      registerAddress: 0,
      quantity: 4,
      timeout: 500,
    });
    expect(fc03.success).toBe(true);
    expect(fc03.data).toEqual([2305, 5000, 0x4366, 0x6666]);

    // Verify scaling (x0.1 V) and Float32 ABCD decoding (230.4)
    const scaledVoltage = applyScaling(fc03.data[0], 'raw', 0.1, 0, 'V');
    expect(scaledVoltage.scaledValue).toBe(230.5);
    expect(scaledVoltage.display).toBe('230.5 V');

    const decodedFloat = decodeRegisters([fc03.data[2], fc03.data[3]], 'float32', 'ABCD');
    expect(decodedFloat.numericValue).toBeCloseTo(230.4, 2);

    const fc04 = await ModbusService.read({
      ...tcpConn(),
      slaveAddress: 1,
      functionCode: 4,
      registerAddress: 0,
      quantity: 8,
      timeout: 500,
    });
    expect(fc04.success).toBe(true);
    const sdmVolts = decodeRegisters([fc04.data[0], fc04.data[1]], 'float32', 'ABCD');
    expect(sdmVolts.numericValue).toBeCloseTo(230.4, 2);
  });

  test('writes FC05, FC06, FC15, FC16 and records write audit actions', async () => {
    const w6 = await ModbusService.write({
      ...tcpConn(),
      slaveAddress: 2,
      functionCode: 6,
      address: 2,
      value: 777,
      timeout: 500,
    });
    expect(w6.success).toBe(true);

    const w16 = await ModbusService.write({
      ...tcpConn(),
      slaveAddress: 2,
      functionCode: 16,
      address: 4,
      values: [11, 22, 33],
      timeout: 500,
    });
    expect(w16.success).toBe(true);

    const w5 = await ModbusService.write({
      ...tcpConn(),
      slaveAddress: 2,
      functionCode: 5,
      address: 1,
      coilValue: true,
      timeout: 500,
    });
    expect(w5.success).toBe(true);

    const w15 = await ModbusService.write({
      ...tcpConn(),
      slaveAddress: 2,
      functionCode: 15,
      address: 2,
      coilValues: [true, true],
      timeout: 500,
    });
    expect(w15.success).toBe(true);

    const verifyRegs = await ModbusService.read({
      ...tcpConn(),
      slaveAddress: 2,
      functionCode: 3,
      registerAddress: 2,
      quantity: 5,
      timeout: 500,
    });
    expect(verifyRegs.data).toEqual([777, 0, 11, 22, 33]);

    const verifyCoils = await ModbusService.read({
      ...tcpConn(),
      slaveAddress: 2,
      functionCode: 1,
      registerAddress: 1,
      quantity: 3,
      timeout: 500,
    });
    expect(verifyCoils.data.slice(0, 3)).toEqual([1, 1, 1]);

    const actions = diagnosticService.getActions(20);
    expect(actions.some((a: { action: string; result?: string }) => a.action === 'write_success' && a.result === 'success')).toBe(true);
  });

  test('runs ModbusQueue sequential polling against simulator and builds report + snapshot comparison', async () => {
    const queue = new ModbusQueue();
    queue.start({
      connectionConfig: tcpConn(),
      interval: 150,
      timeout: 500,
      cards: [
        { cardId: 'card-1', slaveAddress: 1, functionCode: 3, registerAddress: 0, quantity: 4 },
        { cardId: 'card-2', slaveAddress: 2, functionCode: 3, registerAddress: 0, quantity: 2 },
      ],
    });

    await waitMs(350);
    const status = queue.getStatus();
    queue.stop();

    expect(status.running).toBe(true);
    expect(queue.getStatus().running).toBe(false);
    expect(status.results['card-1']?.success).toBe(true);
    expect(status.results['card-1']?.data).toEqual([2305, 5000, 0x4366, 0x6666]);
    expect(status.results['card-2']?.success).toBe(true);
    expect(status.results['card-2']?.data).toEqual([420, 85]);

    // Apply SDM630 profile, round-trip CSV Register Map, and build Commissioning Report
    const profile = getDeviceProfileById('eastron-sdm630')!;
    const workspace = buildWorkspaceFromProfile(profile, 1);
    const csv = exportRegisterMapCsv(workspace.registerAliases, [workspace.deviceAlias]);
    const reimported = importRegisterMapCsv(csv);
    expect(reimported.importedCount).toBe(profile.registers.length);

    const scanBaseline = await ModbusService.scan({ ...tcpConn(), startAddress: 1, endAddress: 2, timeout: 300 });
    const report = buildCommissioningReportData({
      projectName: 'Simulated Plant Audit',
      customerName: 'NanoEdge Test Site',
      engineerName: 'QA Runner',
      connection: { type: 'tcp', port: '', baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', tcpIp: '127.0.0.1', tcpPort: simPort },
      scannedDevices: scanBaseline.devices,
      deviceAliases: [workspace.deviceAlias, { slaveId: 2, alias: 'Furnace Sensor' }],
      readRanges: [{ id: 'card-1', slaveAddress: 1, functionCode: 3, registerAddress: 0, quantity: 4 }],
      readData: [{ rangeId: 'card-1', data: status.results['card-1'].data }],
      registerAliases: reimported.aliases,
      errors: diagnosticService.getErrors(20),
      actions: diagnosticService.getActions(20),
    });

    expect(report.totalDevices).toBe(2);
    expect(report.passedCount).toBe(2);
    expect(report.availabilityPercent).toBe(100);
    const html = renderCommissioningReportHtml(report);
    expect(html).toContain('Simulated Plant Audit');
    expect(html).toContain('100%');

    // Simulate Slave 2 going offline for PM snapshot comparison
    const baseSnap = captureDiagnosticSnapshot({
      id: 'base',
      label: 'Commissioning',
      scannedDevices: scanBaseline.devices,
      deviceAliases: [workspace.deviceAlias, { slaveId: 2, alias: 'Furnace Sensor' }],
      errors: [],
    });

    offlineUnitIds = new Set([2, 3]);
    const scanPm = await ModbusService.scan({ ...tcpConn(), startAddress: 1, endAddress: 2, timeout: 300 });
    expect(scanPm.devices.map((d: { address: number }) => d.address)).toEqual([1]);

    const pmSnap = captureDiagnosticSnapshot({
      id: 'pm',
      label: 'PM Check',
      scannedDevices: scanPm.devices,
      deviceAliases: [workspace.deviceAlias, { slaveId: 2, alias: 'Furnace Sensor' }],
      errors: diagnosticService.getErrors(20),
    });

    const diff = compareSessionSnapshots(baseSnap, pmSnap);
    expect(diff.onlineCountDelta).toBe(-1);
    expect(diff.missingDeviceIds).toEqual([2]);
  });

  test('verifies Keep-Alive reuse, block coalescing, TX/RX hex frames, and Exception 02 diagnosis over real TCP socket', async () => {
    diagnosticService.clearFrames();
    const queue = new ModbusQueue();
    queue.connectionConfig = tcpConn();
    queue.timeout = 300;
    queue.running = true;
    queue.cards = [
      { cardId: 'part-1', slaveAddress: 1, functionCode: 3, registerAddress: 0, quantity: 2 },
      { cardId: 'part-2', slaveAddress: 1, functionCode: 3, registerAddress: 2, quantity: 2 },
      { cardId: 'bad-addr', slaveAddress: 1, functionCode: 3, registerAddress: 999, quantity: 1 },
    ];
    for (const c of queue.cards) {
      queue.cardResults[c.cardId] = { success: false, data: null, error: null, lastUpdated: null };
    }

    await queue._pollAll();
    await queue._pollAll();
    await queue._pollAll();

    const status = queue.getStatus();
    queue.stop();

    // 1. Keep-Alive reused across cycles 2 and 3
    expect(status.stats.keepAliveReuses).toBeGreaterThanOrEqual(2);
    expect(status.stats.reconnectCount).toBe(0);

    // 2. Contiguous cards [0..1] + [2..3] coalesced into one read per cycle -> 3 saves over 3 cycles
    expect(status.stats.coalescedSaves).toBeGreaterThanOrEqual(3);
    expect(status.results['part-1']?.data).toEqual([2305, 5000]);
    expect(status.results['part-2']?.data).toEqual([0x4366, 0x6666]);

    // 3. Wire TX/RX hex frames captured from real socket + Exception 02 diagnosis
    expect(status.recentFrames.length).toBeGreaterThanOrEqual(4);
    const okFrame = status.recentFrames.find((f: { ok: boolean }) => f.ok);
    const excFrame = status.recentFrames.find((f: { exceptionCode?: number | null }) => f.exceptionCode === 2);
    expect(okFrame?.txHex).toMatch(/^[0-9A-F]{2}( [0-9A-F]{2})+$/);
    expect(okFrame?.rxHex).toMatch(/^[0-9A-F]{2}( [0-9A-F]{2})+$/);
    expect(excFrame?.diagnosisHint).toContain('Exception 02');
    expect(diagnosticService.getFrames(50).length).toBeGreaterThanOrEqual(4);
  });
});
