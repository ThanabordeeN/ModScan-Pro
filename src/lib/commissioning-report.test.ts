import {
  buildCommissioningReportData,
  renderCommissioningReportCsv,
  renderCommissioningReportHtml,
  buildCommissioningReportXlsx,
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
      { id: "r1", slaveAddress: 1, functionCode: 3 as const, registerAddress: 0, quantity: 4 },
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

  test("evaluates live P2P scaled values, expected PASS/FAIL rules, custom company branding, and XLSX workbook", () => {
    const report = buildCommissioningReportData({
      ...sampleInput,
      companyName: "ABC Systems Co., Ltd.",
      documentNumber: "SAT-2026-09",
      companyLogoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      liveReadRows: [
        {
          timestamp: "2026-12-22T04:00:00.000Z",
          cardName: "Main Meter",
          slaveId: 1,
          deviceAlias: "Main Power Meter",
          functionCode: 3,
          address: 0,
          registerAlias: "Voltage L1",
          decodeFormat: "int16",
          byteOrder: "ABCD",
          rawValue: 2305,
          decodedValue: "2305",
          scaledValue: 230.5,
          unit: "V",
          displayValue: "230.5 V",
        },
        {
          timestamp: "2026-12-22T04:00:00.000Z",
          cardName: "Main Meter",
          slaveId: 1,
          deviceAlias: "Main Power Meter",
          functionCode: 3,
          address: 2,
          registerAlias: "Frequency",
          decodeFormat: "int16",
          byteOrder: "ABCD",
          rawValue: 5500,
          decodedValue: "5500",
          scaledValue: 55.0,
          unit: "Hz",
          displayValue: "55 Hz",
        },
      ],
      expectedRules: {
        "1-3-0": { min: 210, max: 245, unit: "V" },
        "1-3-2": { min: 49.5, max: 50.5, unit: "Hz" },
      },
    });

    expect(report.p2pRows).toHaveLength(2);
    expect(report.p2pRows[0]).toMatchObject({
      modiconAddress: "40001",
      measuredDisplay: "230.5 V",
      expectedRange: "210 – 245 V",
      verdict: "passed",
    });
    expect(report.p2pRows[1]).toMatchObject({
      modiconAddress: "40003",
      measuredDisplay: "55 Hz",
      verdict: "failed",
    });

    const html = renderCommissioningReportHtml(report);
    expect(html).toContain("ABC Systems Co., Ltd.");
    expect(html).toContain("SAT-2026-09");
    expect(html).toContain("data:image/png;base64,iVBORw0KGgo=");
    expect(html).toContain("230.5 V");
    expect(html).toContain("PASS");

    const xlsxBytes = buildCommissioningReportXlsx(report);
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
  });

  test("marks unread registers with expected rules as NO DATA rather than FAILED", () => {
    const report = buildCommissioningReportData({
      projectName: "Missing Sample Test",
      connection: { type: "tcp", port: "", baudRate: 9600, dataBits: 8, stopBits: 1, parity: "none", tcpIp: "127.0.0.1", tcpPort: 502 },
      scannedDevices: [{ address: 1, responseTime: 10 }],
      deviceAliases: [{ slaveId: 1, alias: "Offline Meter" }],
      readRanges: [{ id: "r1", slaveAddress: 1, functionCode: 3, registerAddress: 0, quantity: 1 }],
      registerAliases: { "1-3-0-0": "Voltage L1" },
      expectedRules: {
        "1-3-0": { min: 210, max: 245, unit: "V" },
      },
    });

    expect(report.p2pRows).toHaveLength(1);
    expect(report.p2pRows[0].verdict).toBe("no-data");
    const html = renderCommissioningReportHtml(report);
    expect(html).toContain("NO DATA");
  });
});
