import type { DeviceAlias } from "@/types/project";
import { getRegKey } from "@/types/dashboard";

export interface ParsedRegisterMapEntry {
  key: string;
  slaveId: number;
  functionCode: number;
  startAddress: number;
  registerIndex: number;
  address: number;
  alias: string;
}

export interface RegisterMapImportResult {
  aliases: Record<string, string>;
  importedCount: number;
  skippedCount: number;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseRegisterKey(key: string): {
  slaveId: number;
  functionCode: number;
  startAddress: number;
  registerIndex: number;
  address: number;
} | null {
  const parts = key.split("-").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
    return null;
  }
  const [slaveId, functionCode, startAddress, registerIndex] = parts;
  if (slaveId < 1 || slaveId > 247 || ![1, 2, 3, 4].includes(functionCode)) {
    return null;
  }
  return {
    slaveId,
    functionCode,
    startAddress,
    registerIndex,
    address: startAddress + registerIndex,
  };
}

/**
 * Exports register aliases (`slaveId-fc-startAddr-regIndex` -> alias) to CSV.
 */
export function exportRegisterMapCsv(
  registerAliases: Record<string, string>,
  deviceAliases: DeviceAlias[] = [],
): string {
  const deviceBySlave = new Map(deviceAliases.map((d) => [d.slaveId, d.alias]));
  const header = [
    "slaveId",
    "functionCode",
    "startAddress",
    "registerIndex",
    "address",
    "alias",
    "deviceName",
  ].join(",");

  const rows: string[] = [];
  const entries = Object.entries(registerAliases)
    .filter(([, alias]) => alias.trim().length > 0)
    .map(([key, alias]) => ({ parsed: parseRegisterKey(key), alias: alias.trim() }))
    .filter((item): item is { parsed: NonNullable<ReturnType<typeof parseRegisterKey>>; alias: string } => item.parsed !== null)
    .sort((a, b) => {
      if (a.parsed.slaveId !== b.parsed.slaveId) return a.parsed.slaveId - b.parsed.slaveId;
      if (a.parsed.functionCode !== b.parsed.functionCode) return a.parsed.functionCode - b.parsed.functionCode;
      return a.parsed.address - b.parsed.address;
    });

  for (const { parsed, alias } of entries) {
    rows.push(
      [
        parsed.slaveId,
        parsed.functionCode,
        parsed.startAddress,
        parsed.registerIndex,
        parsed.address,
        alias,
        deviceBySlave.get(parsed.slaveId) || "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return [header, ...rows].join("\n");
}

/**
 * Parses a register map CSV string into `Record<getRegKey, alias>`.
 * Supports full format (`slaveId,functionCode,startAddress,registerIndex,address,alias`)
 * and simplified format (`slaveId,functionCode,address,alias`).
 */
export function importRegisterMapCsv(csvText: string): RegisterMapImportResult {
  const cleanText = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleanText) {
    return { aliases: {}, importedCount: 0, skippedCount: 0 };
  }

  const lines = cleanText.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { aliases: {}, importedCount: 0, skippedCount: 0 };
  }

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.includes("slaveid") ||
    firstCells.includes("alias") ||
    firstCells.includes("functioncode") ||
    firstCells.includes("address");

  const colIndex = (names: string[], fallback: number): number => {
    if (!hasHeader) return fallback;
    for (const name of names) {
      const idx = firstCells.indexOf(name.toLowerCase());
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const slaveIdx = colIndex(["slaveid", "slave_id", "slave"], 0);
  const fcIdx = colIndex(["functioncode", "fc", "function_code"], 1);
  const startIdx = colIndex(["startaddress", "start_address"], -1);
  const regIndexIdx = colIndex(["registerindex", "register_index", "index"], -1);
  const addrIdx = colIndex(["address", "register", "reg"], startIdx >= 0 ? 4 : 2);
  const aliasIdx = colIndex(["alias", "label", "name", "description"], startIdx >= 0 ? 5 : 3);

  const aliases: Record<string, string> = {};
  let importedCount = 0;
  let skippedCount = 0;

  const startRow = hasHeader ? 1 : 0;
  for (let r = startRow; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r]);
    const slaveId = Number(cells[slaveIdx]);
    const fc = Number(cells[fcIdx]);
    const alias = (cells[aliasIdx] || "").trim();

    if (
      !Number.isInteger(slaveId) ||
      slaveId < 1 ||
      slaveId > 247 ||
      ![1, 2, 3, 4].includes(fc) ||
      !alias
    ) {
      skippedCount++;
      continue;
    }

    let startAddress: number;
    let registerIndex: number;

    if (startIdx >= 0 && regIndexIdx >= 0 && cells[startIdx] !== undefined && cells[regIndexIdx] !== undefined) {
      startAddress = Number(cells[startIdx]);
      registerIndex = Number(cells[regIndexIdx]);
    } else {
      const address = Number(cells[addrIdx]);
      startAddress = address;
      registerIndex = 0;
    }

    if (
      !Number.isInteger(startAddress) ||
      startAddress < 0 ||
      !Number.isInteger(registerIndex) ||
      registerIndex < 0
    ) {
      skippedCount++;
      continue;
    }

    const key = getRegKey(slaveId, fc, startAddress, registerIndex);
    aliases[key] = alias;
    importedCount++;
  }

  return { aliases, importedCount, skippedCount };
}

export function exportRegisterMapJson(
  registerAliases: Record<string, string>,
  deviceAliases: DeviceAlias[] = [],
): string {
  return JSON.stringify(
    {
      format: "modscan-register-map",
      version: 1,
      exportedAt: new Date().toISOString(),
      devices: deviceAliases,
      registerAliases,
    },
    null,
    2,
  );
}

export function importRegisterMapJson(jsonText: string): RegisterMapImportResult {
  try {
    const parsed = JSON.parse(jsonText);
    const rawMap =
      parsed && typeof parsed === "object" && parsed.registerAliases && typeof parsed.registerAliases === "object"
        ? parsed.registerAliases
        : parsed;

    if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) {
      return { aliases: {}, importedCount: 0, skippedCount: 1 };
    }

    const aliases: Record<string, string> = {};
    let importedCount = 0;
    let skippedCount = 0;

    for (const [key, value] of Object.entries(rawMap)) {
      if (typeof value === "string" && value.trim().length > 0 && parseRegisterKey(key) !== null) {
        aliases[key] = value.trim();
        importedCount++;
      } else {
        skippedCount++;
      }
    }

    return { aliases, importedCount, skippedCount };
  } catch {
    return { aliases: {}, importedCount: 0, skippedCount: 1 };
  }
}
