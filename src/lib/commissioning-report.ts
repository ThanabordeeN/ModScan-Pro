import type { ModbusDevice, ReadRange } from "@/types/modbus";
import type { DeviceAlias, ProjectConnection } from "@/types/project";
import type { OperationalErrorLog, ActionLog } from "@/types/diagnostic";
import { parseRegisterKey } from "./register-map";

export type DeviceVerificationStatus = "passed" | "review" | "failed";

export interface CommissioningDeviceRow {
  slaveId: number;
  alias: string;
  remark: string;
  status: DeviceVerificationStatus;
  responseTimeMs: number | null;
}

export interface CommissioningRegisterRow {
  slaveId: number;
  functionCode: number;
  address: number;
  alias: string;
  latestValue: string;
}

export interface CommissioningReportInput {
  projectName: string;
  customerName?: string;
  engineerName?: string;
  notes?: string;
  connection: ProjectConnection;
  scannedDevices: ModbusDevice[];
  deviceAliases: DeviceAlias[];
  readRanges: ReadRange[];
  readData?: { rangeId: string; data: number[] }[] | null;
  registerAliases: Record<string, string>;
  errors?: OperationalErrorLog[];
  actions?: ActionLog[];
  highLatencyThresholdMs?: number;
  generatedAt?: string;
}

export interface CommissioningReportData {
  projectName: string;
  customerName: string;
  engineerName: string;
  notes: string;
  generatedAt: string;
  connectionSummary: string;
  totalDevices: number;
  passedCount: number;
  failedCount: number;
  reviewCount: number;
  availabilityPercent: number;
  averageLatencyMs: number | null;
  devices: CommissioningDeviceRow[];
  registers: CommissioningRegisterRow[];
  errorCount: number;
  writeActionCount: number;
  recentErrors: OperationalErrorLog[];
  recentActions: ActionLog[];
}

function escapeHtml(text: string | number): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatConnectionSummary(connection: ProjectConnection): string {
  if (connection.type === "tcp") {
    return `Modbus TCP — ${connection.tcpIp || "127.0.0.1"}:${connection.tcpPort || 502}`;
  }
  const parityShort =
    connection.parity === "even" ? "E" : connection.parity === "odd" ? "O" : "N";
  return `Modbus RTU — ${connection.port || "N/A"} (${connection.baudRate} ${connection.dataBits}${parityShort}${connection.stopBits})`;
}

export function buildCommissioningReportData(
  input: CommissioningReportInput,
): CommissioningReportData {
  const highLatencyMs = input.highLatencyThresholdMs ?? 250;
  const generatedAt = input.generatedAt || new Date().toISOString();

  const scannedMap = new Map(input.scannedDevices.map((d) => [d.address, d]));
  const aliasMap = new Map(input.deviceAliases.map((d) => [d.slaveId, d]));
  const allSlaveIds = Array.from(
    new Set([...scannedMap.keys(), ...aliasMap.keys()]),
  ).sort((a, b) => a - b);

  const devices: CommissioningDeviceRow[] = allSlaveIds.map((slaveId) => {
    const scanned = scannedMap.get(slaveId);
    const aliasInfo = aliasMap.get(slaveId);
    const responseTimeMs = scanned?.responseTime ?? null;

    let status: DeviceVerificationStatus = "failed";
    if (scanned) {
      status =
        responseTimeMs !== null && responseTimeMs > highLatencyMs
          ? "review"
          : "passed";
    }

    return {
      slaveId,
      alias: aliasInfo?.alias || `Slave ${slaveId}`,
      remark: aliasInfo?.remark || aliasInfo?.description || "",
      status,
      responseTimeMs,
    };
  });

  const passedCount = devices.filter((d) => d.status === "passed").length;
  const reviewCount = devices.filter((d) => d.status === "review").length;
  const failedCount = devices.filter((d) => d.status === "failed").length;
  const totalDevices = devices.length;
  const respondingCount = passedCount + reviewCount;

  const availabilityPercent =
    totalDevices > 0
      ? Number(((respondingCount / totalDevices) * 100).toFixed(2))
      : 0;

  const latencies = devices
    .map((d) => d.responseTimeMs)
    .filter((ms): ms is number => typeof ms === "number" && ms >= 0);

  const averageLatencyMs =
    latencies.length > 0
      ? Number(
          (latencies.reduce((sum, v) => sum + v, 0) / latencies.length).toFixed(1),
        )
      : null;

  // Map latest values from readRanges + readData by (slaveAddress, functionCode, registerAddress)
  const rangeDataByRangeId = new Map(
    (input.readData || []).map((entry) => [entry.rangeId, entry.data]),
  );

  const registers: CommissioningRegisterRow[] = Object.entries(
    input.registerAliases,
  )
    .filter(([, alias]) => alias.trim().length > 0)
    .map(([key, alias]) => {
      const parsed = parseRegisterKey(key);
      if (!parsed) return null;

      let latestValue = "—";
      for (const range of input.readRanges) {
        if (
          range.slaveAddress === parsed.slaveId &&
          range.functionCode === parsed.functionCode &&
          parsed.address >= range.registerAddress &&
          parsed.address < range.registerAddress + range.quantity
        ) {
          const data = rangeDataByRangeId.get(range.id);
          const offset = parsed.address - range.registerAddress;
          if (data && data[offset] !== undefined) {
            latestValue = String(data[offset]);
            break;
          }
        }
      }

      return {
        slaveId: parsed.slaveId,
        functionCode: parsed.functionCode,
        address: parsed.address,
        alias: alias.trim(),
        latestValue,
      };
    })
    .filter((row): row is CommissioningRegisterRow => row !== null)
    .sort((a, b) => {
      if (a.slaveId !== b.slaveId) return a.slaveId - b.slaveId;
      if (a.functionCode !== b.functionCode) return a.functionCode - b.functionCode;
      return a.address - b.address;
    });

  const errors = input.errors || [];
  const actions = input.actions || [];

  return {
    projectName: input.projectName.trim() || "Untitled Modbus Project",
    customerName: input.customerName?.trim() || "—",
    engineerName: input.engineerName?.trim() || "Field Engineer",
    notes: input.notes?.trim() || "",
    generatedAt,
    connectionSummary: formatConnectionSummary(input.connection),
    totalDevices,
    passedCount,
    failedCount,
    reviewCount,
    availabilityPercent,
    averageLatencyMs,
    devices,
    registers,
    errorCount: errors.length,
    writeActionCount: actions.filter((a) => a.module === "write").length,
    recentErrors: errors.slice(0, 10),
    recentActions: actions.slice(0, 10),
  };
}

export function renderCommissioningReportCsv(
  report: CommissioningReportData,
): string {
  const lines: string[] = [
    "Section,Field,Value",
    `Summary,Project,"${report.projectName.replace(/"/g, '""')}"`,
    `Summary,Customer,"${report.customerName.replace(/"/g, '""')}"`,
    `Summary,Engineer,"${report.engineerName.replace(/"/g, '""')}"`,
    `Summary,Generated At,${report.generatedAt}`,
    `Summary,Connection,"${report.connectionSummary.replace(/"/g, '""')}"`,
    `Summary,Total Devices,${report.totalDevices}`,
    `Summary,Passed,${report.passedCount}`,
    `Summary,Review Required,${report.reviewCount}`,
    `Summary,Failed,${report.failedCount}`,
    `Summary,Availability %,${report.availabilityPercent}%`,
    `Summary,Average Latency ms,${report.averageLatencyMs ?? "N/A"}`,
    "",
    "SlaveID,Alias,Status,ResponseTimeMs,Remark",
  ];

  for (const d of report.devices) {
    lines.push(
      `${d.slaveId},"${d.alias.replace(/"/g, '""')}",${d.status.toUpperCase()},${d.responseTimeMs ?? ""},"${d.remark.replace(/"/g, '""')}"`,
    );
  }

  if (report.registers.length > 0) {
    lines.push("", "SlaveID,FunctionCode,Address,Alias,LatestValue");
    for (const r of report.registers) {
      lines.push(
        `${r.slaveId},FC0${r.functionCode},${r.address},"${r.alias.replace(/"/g, '""')}","${r.latestValue.replace(/"/g, '""')}"`,
      );
    }
  }

  return lines.join("\n");
}

export function renderCommissioningReportHtml(
  report: CommissioningReportData,
): string {
  const statusBadge = (status: DeviceVerificationStatus) => {
    if (status === "passed")
      return `<span class="badge ok">PASSED</span>`;
    if (status === "review")
      return `<span class="badge warn">REVIEW</span>`;
    return `<span class="badge fail">FAILED</span>`;
  };

  const deviceRows = report.devices.length
    ? report.devices
        .map(
          (d) => `
      <tr>
        <td class="mono">ID ${d.slaveId}</td>
        <td>${escapeHtml(d.alias)}</td>
        <td>${statusBadge(d.status)}</td>
        <td class="mono">${d.responseTimeMs !== null ? `${d.responseTimeMs} ms` : "—"}</td>
        <td>${escapeHtml(d.remark || "—")}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="empty">No scanned or aliased devices recorded.</td></tr>`;

  const registerRows = report.registers.length
    ? report.registers
        .map(
          (r) => `
      <tr>
        <td class="mono">ID ${r.slaveId}</td>
        <td class="mono">FC0${r.functionCode}</td>
        <td class="mono">${r.address}</td>
        <td>${escapeHtml(r.alias)}</td>
        <td class="mono">${escapeHtml(r.latestValue)}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="empty">No labeled registers recorded.</td></tr>`;

  const errorRows = report.recentErrors.length
    ? report.recentErrors
        .map(
          (e) => `
      <tr>
        <td class="mono">${escapeHtml(new Date(e.timestamp).toLocaleString())}</td>
        <td class="mono">${escapeHtml(e.severity.toUpperCase())}</td>
        <td class="mono">${escapeHtml(e.module)}</td>
        <td>${escapeHtml(e.userMessage || e.message)}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="empty">No operational errors recorded.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Modbus Commissioning Report — ${escapeHtml(report.projectName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 0; padding: 32px; background: #fff; line-height: 1.5; }
    .container { max-width: 960px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f8f62; padding-bottom: 16px; margin-bottom: 24px; }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #0f8f62; }
    h1 { margin: 4px 0 0; font-size: 24px; }
    .meta { text-align: right; font-size: 12px; color: #4b5563; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #d1d5db; padding: 12px 14px; background: #f9fafb; }
    .kpi-label { font-size: 11px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.05em; }
    .kpi-value { font-size: 20px; font-weight: 700; margin-top: 4px; }
    .info-table, table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; }
    th, td { border: 1px solid #d1d5db; padding: 8px 10px; text-align: left; }
    th { background: #f3f4f6; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #374151; }
    h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; color: #111827; border-left: 3px solid #0f8f62; padding-left: 8px; margin: 24px 0 10px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    .badge { display: inline-block; padding: 2px 7px; font-size: 11px; font-weight: 700; border-radius: 3px; }
    .badge.ok { background: #d1fae5; color: #065f46; }
    .badge.warn { background: #fef3c7; color: #92400e; }
    .badge.fail { background: #fee2e2; color: #991b1b; }
    .empty { text-align: center; color: #6b7280; font-style: italic; }
    .notes { border: 1px solid #d1d5db; background: #f9fafb; padding: 12px; font-size: 13px; white-space: pre-wrap; margin-bottom: 24px; }
    .signoff { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 32px; page-break-inside: avoid; }
    .sign-box { border: 1px solid #d1d5db; padding: 16px; }
    .sign-line { border-bottom: 1px solid #9ca3af; height: 42px; margin-bottom: 8px; }
    footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #6b7280; display: flex; justify-content: space-between; }
    @media print { body { padding: 16px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <div class="brand">ModScan by NounX Lab</div>
        <h1>Modbus Commissioning Report</h1>
      </div>
      <div class="meta">
        <div>Generated: ${escapeHtml(new Date(report.generatedAt).toLocaleString())}</div>
        <div>${escapeHtml(report.connectionSummary)}</div>
      </div>
    </header>

    <table class="info-table">
      <tbody>
        <tr><th>Project</th><td>${escapeHtml(report.projectName)}</td><th>Customer / Site</th><td>${escapeHtml(report.customerName)}</td></tr>
        <tr><th>Engineer</th><td>${escapeHtml(report.engineerName)}</td><th>Errors / Write Actions</th><td>${report.errorCount} errors · ${report.writeActionCount} write actions</td></tr>
      </tbody>
    </table>

    <div class="grid">
      <div class="kpi"><div class="kpi-label">Total Devices</div><div class="kpi-value">${report.totalDevices}</div></div>
      <div class="kpi"><div class="kpi-label">Passed / Review / Failed</div><div class="kpi-value">${report.passedCount} / ${report.reviewCount} / ${report.failedCount}</div></div>
      <div class="kpi"><div class="kpi-label">Availability</div><div class="kpi-value">${report.availabilityPercent}%</div></div>
      <div class="kpi"><div class="kpi-label">Avg Latency</div><div class="kpi-value">${report.averageLatencyMs !== null ? `${report.averageLatencyMs} ms` : "—"}</div></div>
    </div>

    ${report.notes ? `<h2>Topology & Field Notes</h2><div class="notes">${escapeHtml(report.notes)}</div>` : ""}

    <h2>Device Inventory & Verification</h2>
    <table>
      <thead><tr><th>Slave ID</th><th>Device Alias</th><th>Status</th><th>Response Time</th><th>Remark</th></tr></thead>
      <tbody>${deviceRows}</tbody>
    </table>

    <h2>Register Verification</h2>
    <table>
      <thead><tr><th>Slave ID</th><th>Function</th><th>Address</th><th>Register Alias</th><th>Latest Value</th></tr></thead>
      <tbody>${registerRows}</tbody>
    </table>

    <h2>Recent Communication Exceptions & Errors</h2>
    <table>
      <thead><tr><th>Timestamp</th><th>Severity</th><th>Source</th><th>Message</th></tr></thead>
      <tbody>${errorRows}</tbody>
    </table>

    <div class="signoff">
      <div class="sign-box">
        <div class="kpi-label">Engineer Approval</div>
        <div class="sign-line"></div>
        <div>${escapeHtml(report.engineerName)} · Date: _______________</div>
      </div>
      <div class="sign-box">
        <div class="kpi-label">Customer Acceptance</div>
        <div class="sign-line"></div>
        <div>${escapeHtml(report.customerName)} · Date: _______________</div>
      </div>
    </div>

    <footer>
      <span>Generated by ModScan Community (NounX Lab)</span>
      <span>https://modscan.nounxlab.com</span>
    </footer>
  </div>
</body>
</html>`;
}
