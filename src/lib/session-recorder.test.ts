import {
  captureDiagnosticSnapshot,
  compareSessionSnapshots,
} from "./session-recorder";

describe("session-recorder", () => {
  test("captures snapshot metrics and compares baseline vs current", () => {
    const baseline = captureDiagnosticSnapshot({
      id: "base",
      label: "Initial Commissioning",
      capturedAt: "2026-06-09T09:00:00.000Z",
      scannedDevices: [
        { address: 1, responseTime: 25 },
        { address: 2, responseTime: 35 },
      ],
      deviceAliases: [
        { slaveId: 1, alias: "Meter 1" },
        { slaveId: 2, alias: "Meter 2" },
      ],
      errors: [],
    });

    const current = captureDiagnosticSnapshot({
      id: "pm",
      label: "PM Check",
      capturedAt: "2026-12-22T09:00:00.000Z",
      scannedDevices: [
        { address: 1, responseTime: 85 },
      ],
      deviceAliases: [
        { slaveId: 1, alias: "Meter 1" },
        { slaveId: 2, alias: "Meter 2" },
      ],
      errors: [
        {
          id: "e1",
          timestamp: "2026-12-22T08:59:00.000Z",
          severity: "error",
          module: "read",
          action: "read",
          message: "Modbus response timeout",
          userMessage: "Device 2 timed out",
        },
      ],
    });

    expect(baseline.onlineCount).toBe(2);
    expect(baseline.averageLatencyMs).toBe(30);
    expect(current.onlineCount).toBe(1);
    expect(current.offlineCount).toBe(1);
    expect(current.timeoutErrorCount).toBe(1);

    const diff = compareSessionSnapshots(baseline, current);
    expect(diff.onlineCountDelta).toBe(-1);
    expect(diff.averageLatencyDeltaMs).toBe(55);
    expect(diff.missingDeviceIds).toEqual([2]);
    expect(diff.latencyRegressions).toEqual([
      {
        slaveId: 1,
        alias: "Meter 1",
        baselineMs: 25,
        currentMs: 85,
        deltaMs: 60,
      },
    ]);
  });

  test("calculates timeoutRatePercent from actual totalRequests rather than device+error count", () => {
    const snap = captureDiagnosticSnapshot({
      label: "100-poll run",
      scannedDevices: [{ address: 1, responseTime: 18 }],
      deviceAliases: [{ slaveId: 1, alias: "Meter 1" }],
      errors: [
        {
          id: "e1",
          timestamp: "2026-12-22T09:00:00.000Z",
          severity: "error",
          module: "read",
          action: "read",
          message: "Timed out",
          userMessage: "Device timed out",
        },
        {
          id: "e2",
          timestamp: "2026-12-22T09:01:00.000Z",
          severity: "warning",
          module: "project",
          action: "save",
          message: "Permission denied",
          userMessage: "Failed to save log",
        },
      ],
      totalRequests: 200,
      timeoutCount: 5,
    });

    expect(snap.totalRequests).toBe(200);
    expect(snap.timeoutErrorCount).toBe(5);
    expect(snap.timeoutRatePercent).toBe(2.5);
  });
});
