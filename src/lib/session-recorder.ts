import type { ModbusDevice } from "@/types/modbus";
import type { DeviceAlias } from "@/types/project";
import type { OperationalErrorLog } from "@/types/diagnostic";

export interface SnapshotDeviceEntry {
  slaveId: number;
  alias: string;
  online: boolean;
  responseTimeMs: number | null;
}

export interface DiagnosticSnapshot {
  id: string;
  label: string;
  capturedAt: string;
  deviceCount: number;
  onlineCount: number;
  offlineCount: number;
  averageLatencyMs: number | null;
  errorCount: number;
  timeoutErrorCount: number;
  totalRequests: number | null;
  timeoutRatePercent: number;
  devices: SnapshotDeviceEntry[];
}

export interface SnapshotComparison {
  baselineLabel: string;
  currentLabel: string;
  deviceCountDelta: number;
  onlineCountDelta: number;
  averageLatencyDeltaMs: number | null;
  timeoutRateDeltaPercent: number;
  missingDeviceIds: number[];
  addedDeviceIds: number[];
  latencyRegressions: {
    slaveId: number;
    alias: string;
    baselineMs: number;
    currentMs: number;
    deltaMs: number;
  }[];
}

export function captureDiagnosticSnapshot(input: {
  label: string;
  scannedDevices: ModbusDevice[];
  deviceAliases: DeviceAlias[];
  errors: OperationalErrorLog[];
  totalRequests?: number;
  timeoutCount?: number;
  scannedCount?: number;
  capturedAt?: string;
  id?: string;
}): DiagnosticSnapshot {
  const capturedAt = input.capturedAt || new Date().toISOString();
  const id = input.id || `snap-${Date.now()}`;
  const scannedMap = new Map(input.scannedDevices.map((d) => [d.address, d]));
  const aliasMap = new Map(input.deviceAliases.map((d) => [d.slaveId, d.alias]));

  const allIds = Array.from(
    new Set([...scannedMap.keys(), ...aliasMap.keys()]),
  ).sort((a, b) => a - b);

  const devices: SnapshotDeviceEntry[] = allIds.map((slaveId) => {
    const scanned = scannedMap.get(slaveId);
    return {
      slaveId,
      alias: aliasMap.get(slaveId) || `Slave ${slaveId}`,
      online: Boolean(scanned),
      responseTimeMs: scanned?.responseTime ?? null,
    };
  });

  const onlineDevices = devices.filter((d) => d.online);
  const latencies = onlineDevices
    .map((d) => d.responseTimeMs)
    .filter((v): v is number => typeof v === "number" && v >= 0);

  const averageLatencyMs =
    latencies.length > 0
      ? Number(
          (latencies.reduce((sum, v) => sum + v, 0) / latencies.length).toFixed(1),
        )
      : null;

  const logTimeoutCount = input.errors.filter((e) =>
    `${e.message} ${e.rawError || ""}`.toLowerCase().includes("timeout"),
  ).length;
  const timeoutErrorCount =
    typeof input.timeoutCount === "number" && input.timeoutCount >= 0
      ? input.timeoutCount
      : logTimeoutCount;

  let totalRequests: number | null = null;
  let timeoutRatePercent = 0;
  if (typeof input.totalRequests === "number" && input.totalRequests > 0) {
    totalRequests = input.totalRequests;
    timeoutRatePercent = Number(
      Math.min(100, (timeoutErrorCount / input.totalRequests) * 100).toFixed(2),
    );
  } else if (typeof input.scannedCount === "number" && input.scannedCount > 0) {
    totalRequests = input.scannedCount;
    timeoutRatePercent = Number(
      Math.min(100, (timeoutErrorCount / input.scannedCount) * 100).toFixed(2),
    );
  } else if (timeoutErrorCount > 0) {
    const attemptFallback = Math.max(onlineDevices.length + timeoutErrorCount, 1);
    timeoutRatePercent = Number(
      Math.min(100, (timeoutErrorCount / attemptFallback) * 100).toFixed(2),
    );
  }

  return {
    id,
    label: input.label.trim() || `Snapshot ${new Date(capturedAt).toLocaleString()}`,
    capturedAt,
    deviceCount: devices.length,
    onlineCount: onlineDevices.length,
    offlineCount: devices.length - onlineDevices.length,
    averageLatencyMs,
    errorCount: input.errors.length,
    timeoutErrorCount,
    totalRequests,
    timeoutRatePercent,
    devices,
  };
}

export function compareSessionSnapshots(
  baseline: DiagnosticSnapshot,
  current: DiagnosticSnapshot,
): SnapshotComparison {
  const baseMap = new Map(baseline.devices.map((d) => [d.slaveId, d]));
  const currMap = new Map(current.devices.map((d) => [d.slaveId, d]));

  const missingDeviceIds = baseline.devices
    .filter((d) => d.online && !currMap.get(d.slaveId)?.online)
    .map((d) => d.slaveId);

  const addedDeviceIds = current.devices
    .filter((d) => d.online && !baseMap.get(d.slaveId)?.online)
    .map((d) => d.slaveId);

  const latencyRegressions: SnapshotComparison["latencyRegressions"] = [];
  for (const currDev of current.devices) {
    const baseDev = baseMap.get(currDev.slaveId);
    if (
      baseDev &&
      baseDev.responseTimeMs !== null &&
      currDev.responseTimeMs !== null
    ) {
      const deltaMs = Number((currDev.responseTimeMs - baseDev.responseTimeMs).toFixed(1));
      if (deltaMs >= 20) {
        latencyRegressions.push({
          slaveId: currDev.slaveId,
          alias: currDev.alias,
          baselineMs: baseDev.responseTimeMs,
          currentMs: currDev.responseTimeMs,
          deltaMs,
        });
      }
    }
  }

  const averageLatencyDeltaMs =
    baseline.averageLatencyMs !== null && current.averageLatencyMs !== null
      ? Number((current.averageLatencyMs - baseline.averageLatencyMs).toFixed(1))
      : null;

  return {
    baselineLabel: baseline.label,
    currentLabel: current.label,
    deviceCountDelta: current.deviceCount - baseline.deviceCount,
    onlineCountDelta: current.onlineCount - baseline.onlineCount,
    averageLatencyDeltaMs,
    timeoutRateDeltaPercent: Number(
      (current.timeoutRatePercent - baseline.timeoutRatePercent).toFixed(2),
    ),
    missingDeviceIds,
    addedDeviceIds,
    latencyRegressions,
  };
}
