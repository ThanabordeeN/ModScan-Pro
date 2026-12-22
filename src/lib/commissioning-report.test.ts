import {
  buildCommissioningReportData,
  renderCommissioningReportCsv,
  renderCommissioningReportHtml,
} from "./commissioning-report";

describe("commissioning-report", () => {
  const sampleInput = {
    projectName: "Factory Energy Monitoring",
    customerName: "ABC Manufacturing",
    engineerName: "Field Engineer",
    notes: "RS485 daisy chain 120m",
    connection: {
      type: "serial" as const,
      port: "/dev/ttyUSB0",
      baudRate: 9600,
      dataBits: 8 as const,
      stopBits: 1 as const,
      parity: "even" as const,
    },
    scannedDevices: [
      { address: 1, responseTime: 24 },
      { address: 2, responseTime: 310 },
    ],
    deviceAliases: [
      { slaveId: 1, alias: "Main Power Meter", remark: "SDM630" },
      { slaveId: 2, alias: "Sub Meter B" },
      { slaveId: 3, alias: "Offline Chiller" },
    ],
    readRanges: [
      { id: "r1", slaveAddress: 1, functionCode: 3, registerAddress: 0, quantity: 4 },
    ],
    readData: [{ rangeId: "r1", data: [2305, 0, 500, 0] }],
    registerAliases: {
      "1-3-0-0": "Voltage L1 (x0.1V)",
      "1-3-0-2": "Frequency (x0.01Hz)",
    },
    generatedAt: "2026-12-22T04:00:00.000Z",
  };

  test("computes KPI summary and device verification statuses", () => {
    const report = buildCommissioningReportData(sampleInput);

    expect(report.totalDevices).toBe(3);
    expect(report.passedCount).toBe(1);
    expect(report.reviewCount).toBe(1);
    expect(report.failedCount).toBe(1);
    expect(report.availabilityPercent).toBe(66.67);
    expect(report.averageLatencyMs).toBe(167);
    expect(report.connectionSummary).toBe("Modbus RTU — /dev/ttyUSB0 (9600 8E1)");
    expect(report.registers).toEqual([
      { slaveId: 1, functionCode: 3, address: 0, alias: "Voltage L1 (x0.1V)", latestValue: "2305" },
      { slaveId: 1, functionCode: 3, address: 2, alias: "Frequency (x0.01Hz)", latestValue: "500" },
    ]);
  });

  test("renders HTML and CSV reports safely", () => {
    const report = buildCommissioningReportData(sampleInput);
    const html = renderCommissioningReportHtml(report);
    const csv = renderCommissioningReportCsv(report);

    expect(html).toContain("Modbus Commissioning Report");
    expect(html).toContain("Factory Energy Monitoring");
    expect(html).toContain("ABC Manufacturing");
    expect(html).toContain("PASSED");
    expect(html).toContain("REVIEW");
    expect(html).toContain("FAILED");
    expect(csv).toContain("Summary,Availability %,66.67%");
    expect(csv).toContain("1,FC03,0,\"Voltage L1 (x0.1V)\",\"2305\"");
  });
});
