import { decodeRegisters, FORMAT_REGISTER_COUNT } from "@/lib/modbus-decoder";
import { applyScaling, getRegKey, type DashboardCard } from "@/types/dashboard";
import type { DashboardCardResult, LogEntry } from "@/types/electron-api";
import type { DeviceAlias } from "@/types/project";

export interface ReadExportRow {
  timestamp: string;
  cardName: string;
  slaveId: number;
  deviceAlias: string;
  functionCode: number;
  address: number;
  registerAlias: string;
  decodeFormat: string;
  byteOrder: string;
  rawValue: number;
  decodedValue: string;
  scaledValue: number | null;
  unit: string;
  displayValue: string;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const SNAPSHOT_HEADER = [
  "Timestamp",
  "CardName",
  "SlaveID",
  "DeviceAlias",
  "FunctionCode",
  "Address",
  "RegisterAlias",
  "DecodeFormat",
  "ByteOrder",
  "RawValue",
  "DecodedValue",
  "ScaledValue",
  "Unit",
  "DisplayValue",
].join(",");

/**
 * Extracts structured register readings from current Read & Poll cards and results,
 * applying each card's decode format, byte order, scaling factor/offset, and unit.
 */
export function extractReadCardRows(
  cards: DashboardCard[],
  results: Record<string, DashboardCardResult> | undefined,
  registerAliases: Record<string, string> = {},
  deviceAliases: DeviceAlias[] = [],
  fallbackTimestamp = new Date().toISOString(),
): ReadExportRow[] {
  if (!results || cards.length === 0) return [];

  const aliasBySlave = new Map(deviceAliases.map((d) => [d.slaveId, d.alias]));
  const rows: ReadExportRow[] = [];

  for (const card of cards) {
    const res = results[card.cardId];
    if (!res?.success || !res.data || res.data.length === 0) continue;

    const timestamp = res.lastUpdated || fallbackTimestamp;
    const slaveId = Number(card.slaveAddress) || 1;
    const startAddr = Number(card.registerAddress) || 0;
    const deviceAlias = aliasBySlave.get(slaveId) || "";
    const decodeFormat = card.decodeFormat || "raw";
    const byteOrder = card.byteOrder || "ABCD";
    const scaleFactor = card.scaleFactor ?? 1;
    const scaleOffset = card.scaleOffset ?? 0;
    const unit = (card.unit || "").trim();
    const regCount = FORMAT_REGISTER_COUNT[decodeFormat];
    const data = res.data;

    const pushRow = (
      regIdx: number,
      rawValue: number,
      fmt: typeof decodeFormat,
      decodedDisplay: string,
      scaledValue: number | null,
      scaledDisplay: string | null,
    ) => {
      const regKey = getRegKey(slaveId, card.functionCode, startAddr, regIdx);
      rows.push({
        timestamp,
        cardName: card.name,
        slaveId,
        deviceAlias,
        functionCode: card.functionCode,
        address: startAddr + regIdx,
        registerAlias: registerAliases[regKey] || "",
        decodeFormat: fmt,
        byteOrder,
        rawValue,
        decodedValue: decodedDisplay,
        scaledValue,
        unit,
        displayValue: scaledDisplay ?? decodedDisplay,
      });
    };

    if (regCount === 1) {
      for (let i = 0; i < data.length; i++) {
        const decoded = decodeRegisters([data[i]], decodeFormat, byteOrder);
        const scaled = applyScaling(decoded.numericValue, decodeFormat, scaleFactor, scaleOffset, unit);
        pushRow(i, data[i], decodeFormat, decoded.display, scaled.scaledValue, scaled.display);
      }
    } else {
      for (let i = 0; i < data.length; i += regCount) {
        const chunk = data.slice(i, i + regCount);
        if (chunk.length < regCount) {
          for (let j = 0; j < chunk.length; j++) {
            const scaled = applyScaling(chunk[j], "raw", scaleFactor, scaleOffset, unit);
            pushRow(i + j, chunk[j], "raw", String(chunk[j]), scaled.scaledValue, scaled.display);
          }
          break;
        }
        const decoded = decodeRegisters(chunk, decodeFormat, byteOrder);
        const scaled = applyScaling(decoded.numericValue, decodeFormat, scaleFactor, scaleOffset, unit);
        pushRow(i, chunk[0], decodeFormat, decoded.display, scaled.scaledValue, scaled.display);
      }
    }
  }

  return rows;
}

/**
 * Formats extracted Read & Poll rows into a CSV string with UTF-8 headers.
 */
export function buildReadSnapshotCsv(rows: ReadExportRow[]): string {
  const lines = rows.map((r) =>
    [
      r.timestamp,
      r.cardName,
      r.slaveId,
      r.deviceAlias,
      r.functionCode,
      r.address,
      r.registerAlias,
      r.decodeFormat,
      r.byteOrder,
      r.rawValue,
      r.decodedValue,
      r.scaledValue ?? "",
      r.unit,
      r.displayValue,
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [SNAPSHOT_HEADER, ...lines].join("\n");
}

/**
 * Converts ReadExportRow items into logger:log IPC entries.
 */
export function toLoggerEntries(rows: ReadExportRow[]): LogEntry[] {
  return rows.map((r) => ({
    timestamp: r.timestamp,
    slaveId: r.slaveId,
    address: r.address,
    value: r.rawValue,
    fc: r.functionCode,
    cardName: r.cardName,
    registerAlias: r.registerAlias,
    decodeFormat: r.decodeFormat,
    decodedValue: r.decodedValue,
    scaledValue: r.scaledValue,
    unit: r.unit,
    displayValue: r.displayValue,
  }));
}
