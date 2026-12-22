import type { ModbusDevice, ReadRange } from "@/types/modbus";
import type { DeviceAlias, ProjectConnection } from "@/types/project";
import type { OperationalErrorLog, ActionLog } from "@/types/diagnostic";
import type { ReadExportRow } from "./read-export";
import { formatModbusAddress } from "./modbus-address";
import { buildXlsxWorkbook } from "./xlsx-writer";
import { parseRegisterKey } from "./register-map";

export type DeviceVerificationStatus = "passed" | "review" | "failed";
export type P2PVerdict = "passed" | "failed" | "no-data" | "recorded";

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

export interface CommissioningP2PRow {
  slaveId: number;
  functionCode: number;
  address: number;
  modiconAddress: string;
  alias: string;
  decodeFormat: string;
  rawValue: number | null;
  scaledValue: number | null;
  unit: string;
  measuredDisplay: string;
  expectedRange: string;
  verdict: P2PVerdict;
  timestamp: string;
}

export interface RegisterExpectedRule {
  min?: number;
  max?: number;
  unit?: string;
}

export interface CommissioningReportInput {
  projectName: string;
  customerName?: string;
  engineerName?: string;
  companyName?: string;
  companyLogoDataUrl?: string;
  documentNumber?: string;
  notes?: string;
  connection: ProjectConnection;
  scannedDevices: ModbusDevice[];
  deviceAliases: DeviceAlias[];
  readRanges: ReadRange[];
  readData?: { rangeId: string; data: number[] }[] | null;
  liveReadRows?: ReadExportRow[];
  expectedRules?: Record<string, RegisterExpectedRule>;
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
  companyName: string;
  companyLogoDataUrl: string | null;
  documentNumber: string;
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
  p2pRows: CommissioningP2PRow[];
  errorCount: number;
  writeActionCount: number;
  recentErrors: OperationalErrorLog[];
  recentActions: ActionLog[];
}

export function suggestExpectedRules(
  liveReadRows: ReadExportRow[],
  existing: Record<string, RegisterExpectedRule> = {},
): Record<string, RegisterExpectedRule> {
  const unitDefaults: Record<string, { min: number; max: number }> = {
    V: { min: 207, max: 253 },
    Hz: { min: 49.5, max: 50.5 },
    PF: { min: 0.85, max: 1 },
    "°C": { min: 15, max: 45 },
    "%RH": { min: 20, max: 80 },
    pH: { min: 5.5, max: 8.5 },
  };
  const next: Record<string, RegisterExpectedRule> = { ...existing };
  for (const row of liveReadRows) {
    const key = `${row.slaveId}-${row.functionCode}-${row.address}`;
    if (next[key]) continue;
    const preset = unitDefaults[(row.unit || "").trim()];
    if (preset) {
      next[key] = { ...preset, unit: row.unit.trim() };
    }
  }
  return next;
}

function evaluateRuleVerdict(
  measuredNum: number | null,
  rule: RegisterExpectedRule | undefined,
  unitFallback: string,
): { verdict: P2PVerdict; expectedRange: string } {
  if (!rule || (rule.min === undefined && rule.max === undefined)) {
    return { verdict: "recorded", expectedRange: "—" };
  }
  const unitLabel = rule.unit || unitFallback || "";
  const expectedRange = `${rule.min ?? "-∞"} – ${rule.max ?? "+∞"}${unitLabel ? ` ${unitLabel}` : ""}`;
  if (measuredNum === null) {
    return { verdict: "no-data", expectedRange };
  }
  const aboveMin = rule.min === undefined || measuredNum >= rule.min;
  const belowMax = rule.max === undefined || measuredNum <= rule.max;
  return { verdict: aboveMin && belowMax ? "passed" : "failed", expectedRange };
}

function sanitizeLogoDataUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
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

  // Map live Read & Poll rows by "{slaveId}-{fc}-{address}" for scaled engineering values
  const liveByAddr = new Map<string, ReadExportRow>();
  for (const row of input.liveReadRows || []) {
    liveByAddr.set(`${row.slaveId}-${row.functionCode}-${row.address}`, row);
  }
  const rulesByAddr = input.expectedRules || {};

  // Build P2P checkout rows merging live read readings + aliases + expected thresholds
  const p2pMap = new Map<string, CommissioningP2PRow>();

  for (const reg of registers) {
    const addrKey = `${reg.slaveId}-${reg.functionCode}-${reg.address}`;
    const live = liveByAddr.get(addrKey);
    const rule = rulesByAddr[addrKey];
    const measuredNum =
      live?.scaledValue ??
      (reg.latestValue !== "—" && !Number.isNaN(Number(reg.latestValue))
        ? Number(reg.latestValue)
        : null);
    const { verdict, expectedRange } = evaluateRuleVerdict(
      measuredNum,
      rule,
      live?.unit || "",
    );
    p2pMap.set(addrKey, {
      slaveId: reg.slaveId,
      functionCode: reg.functionCode,
      address: reg.address,
      modiconAddress: formatModbusAddress(reg.address, reg.functionCode, "1-based"),
      alias: reg.alias,
      decodeFormat: live?.decodeFormat || "raw",
      rawValue: live?.rawValue ?? (reg.latestValue !== "—" && !Number.isNaN(Number(reg.latestValue)) ? Number(reg.latestValue) : null),
      scaledValue: live?.scaledValue ?? null,
      unit: live?.unit || rule?.unit || "",
      measuredDisplay: live?.displayValue || reg.latestValue,
      expectedRange,
      verdict,
      timestamp: live?.timestamp || generatedAt,
    });
  }

  for (const live of input.liveReadRows || []) {
    const addrKey = `${live.slaveId}-${live.functionCode}-${live.address}`;
    if (p2pMap.has(addrKey)) continue;
    const rule = rulesByAddr[addrKey];
    const { verdict, expectedRange } = evaluateRuleVerdict(
      live.scaledValue,
      rule,
      live.unit,
    );
    p2pMap.set(addrKey, {
      slaveId: live.slaveId,
      functionCode: live.functionCode,
      address: live.address,
      modiconAddress: formatModbusAddress(live.address, live.functionCode, "1-based"),
      alias: live.registerAlias || live.cardName || `Reg ${live.address}`,
      decodeFormat: live.decodeFormat,
      rawValue: live.rawValue,
      scaledValue: live.scaledValue,
      unit: live.unit,
      measuredDisplay: live.displayValue,
      expectedRange,
      verdict,
      timestamp: live.timestamp,
    });
  }

  const p2pRows = Array.from(p2pMap.values()).sort((a, b) => {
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
    companyName: input.companyName?.trim() || "ModScan by NounX Lab",
    companyLogoDataUrl: sanitizeLogoDataUrl(input.companyLogoDataUrl),
    documentNumber: input.documentNumber?.trim() || `COMM-${generatedAt.slice(0, 10).replace(/-/g, "")}`,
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
    p2pRows,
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

  const verdictBadge = (verdict: P2PVerdict) => {
    if (verdict === "passed") return `<span class="badge ok">PASS</span>`;
    if (verdict === "failed") return `<span class="badge fail">FAIL</span>`;
    if (verdict === "no-data") return `<span class="badge warn">NO DATA</span>`;
    return `<span class="badge neutral">RECORDED</span>`;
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

  const registerRows = report.p2pRows.length
    ? report.p2pRows
        .map(
          (r) => `
      <tr>
        <td class="mono">ID ${r.slaveId}</td>
        <td class="mono">FC0${r.functionCode}:${r.address} (${r.modiconAddress})</td>
        <td>${escapeHtml(r.alias)}</td>
        <td class="mono">${escapeHtml(r.decodeFormat)}</td>
        <td class="mono">${escapeHtml(r.measuredDisplay)}</td>
        <td class="mono">${escapeHtml(r.expectedRange)}</td>
        <td>${verdictBadge(r.verdict)}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="7" class="empty">No labeled registers recorded.</td></tr>`;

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
    @page { size: A4; margin: 10mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Thai", "Sarabun", "Leelawadee UI", sans-serif; color: #111827; margin: 0; padding: 20px; background: #fff; line-height: 1.4; font-size: 12px; }
    .container { max-width: 960px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0891b2; padding-bottom: 12px; margin-bottom: 14px; gap: 16px; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .company-logo { max-height: 44px; max-width: 140px; object-fit: contain; }
    .brand { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #0891b2; }
    h1 { margin: 2px 0 0; font-size: 20px; letter-spacing: -0.02em; }
    .meta { text-align: right; font-size: 11px; color: #4b5563; line-height: 1.45; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #d1d5db; padding: 8px 11px; background: #f9fafb; border-radius: 4px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.05em; }
    .kpi-value { font-size: 18px; font-weight: 700; margin-top: 2px; }
    .info-table, table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 12px; }
    th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
    th { background: #f3f4f6; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #374151; }
    h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #111827; border-left: 3px solid #0891b2; padding-left: 8px; margin: 14px 0 8px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
    .badge { display: inline-block; padding: 2px 6px; font-size: 10px; font-weight: 700; border-radius: 3px; }
    .badge.ok { background: #d1fae5; color: #065f46; }
    .badge.warn { background: #fef3c7; color: #92400e; }
    .badge.fail { background: #fee2e2; color: #991b1b; }
    .badge.neutral { background: #e5e7eb; color: #374151; }
    .empty { text-align: center; color: #6b7280; font-style: italic; }
    .notes { border: 1px solid #d1d5db; background: #f9fafb; padding: 8px 10px; font-size: 12px; white-space: pre-wrap; margin-bottom: 14px; border-radius: 4px; }
    .signoff { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 18px; page-break-inside: avoid; }
    .sign-box { border: 1px solid #d1d5db; padding: 12px; border-radius: 4px; }
    .sign-line { border-bottom: 1px solid #9ca3af; height: 28px; margin-bottom: 6px; }
    footer { margin-top: 14px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 10px; color: #6b7280; display: flex; justify-content: space-between; }
    @media print { body { padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="header-left">
        ${report.companyLogoDataUrl ? `<img src="${report.companyLogoDataUrl}" alt="Company Logo" class="company-logo" />` : ""}
        <div>
          <div class="brand">${escapeHtml(report.companyName)}</div>
          <h1>Modbus Commissioning Report</h1>
        </div>
      </div>
      <div class="meta">
        <div>Doc: ${escapeHtml(report.documentNumber)}</div>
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

    <h2>Point-to-Point (P2P) Register Verification</h2>
    <table>
      <thead><tr><th>Slave</th><th>Address (0-idx / Modicon)</th><th>Parameter / Alias</th><th>Format</th><th>Measured Value</th><th>Expected</th><th>Verdict</th></tr></thead>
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
      <span>${escapeHtml(report.companyName)} · Generated by ModScan Pro</span>
      <span>https://modscan.nounxlab.com</span>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Generates a 4-sheet Excel (.xlsx) commissioning workbook for Point-to-Point site handoff.
 */
export function buildCommissioningReportXlsx(
  report: CommissioningReportData,
): Uint8Array {
  return buildXlsxWorkbook([
    {
      name: "Cover & Summary",
      headers: ["Field", "Value"],
      rows: [
        ["Document No", report.documentNumber],
        ["Company", report.companyName],
        ["Project", report.projectName],
        ["Customer / Site", report.customerName],
        ["Field Engineer", report.engineerName],
        ["Generated At", report.generatedAt],
        ["Bus / Connection", report.connectionSummary],
        ["Total Devices", report.totalDevices],
        ["Passed Devices", report.passedCount],
        ["Review Required", report.reviewCount],
        ["Failed / Offline Devices", report.failedCount],
        ["Availability %", report.availabilityPercent],
        ["Average Latency (ms)", report.averageLatencyMs ?? "N/A"],
        ["Error Log Count", report.errorCount],
        ["Write Actions Count", report.writeActionCount],
        ["Field Notes", report.notes],
      ],
    },
    {
      name: "Device Inventory",
      headers: ["Slave ID", "Device Alias", "Status", "Response Time (ms)", "Remark"],
      rows: report.devices.map((d) => [
        d.slaveId,
        d.alias,
        d.status.toUpperCase(),
        d.responseTimeMs,
        d.remark,
      ]),
    },
    {
      name: "P2P Register Checkout",
      headers: [
        "Slave ID",
        "Function",
        "0-Based Addr",
        "Modicon Addr",
        "Parameter / Alias",
        "Format",
        "Raw Value",
        "Measured Value",
        "Unit",
        "Expected Range",
        "Verdict",
        "Timestamp",
      ],
      rows: report.p2pRows.map((r) => [
        r.slaveId,
        `FC0${r.functionCode}`,
        r.address,
        r.modiconAddress,
        r.alias,
        r.decodeFormat,
        r.rawValue,
        r.scaledValue ?? r.measuredDisplay,
        r.unit,
        r.expectedRange,
        r.verdict.toUpperCase(),
        r.timestamp,
      ]),
    },
    {
      name: "Errors & Write Audit",
      headers: ["Type", "Timestamp", "Severity / Risk", "Module", "Action / Message"],
      rows: [
        ...report.recentErrors.map((e) => [
          "ERROR",
          e.timestamp,
          e.severity.toUpperCase(),
          e.module,
          e.userMessage || e.message,
        ]),
        ...report.recentActions.map((a) => [
          "ACTION",
          a.timestamp,
          (a.riskLevel || "low").toUpperCase(),
          a.module,
          a.description || a.action,
        ]),
      ],
    },
  ]);
}
