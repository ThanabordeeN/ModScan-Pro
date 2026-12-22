export type AddressingMode = "0-based" | "1-based";

/**
 * Returns the standard Modicon 1-based prefix base for a Modbus Function Code:
 * - FC 01 / 05 / 15 (Coils): 0 (00001+)
 * - FC 02 (Discrete Inputs): 10000 (10001+)
 * - FC 04 (Input Registers): 30000 (30001+)
 * - FC 03 / 06 / 16 (Holding Registers): 40000 (40001+)
 */
export function getModiconPrefixBase(functionCode: number): number {
  switch (functionCode) {
    case 1:
    case 5:
    case 15:
      return 0;
    case 2:
      return 10000;
    case 4:
      return 30000;
    case 3:
    case 6:
    case 16:
    default:
      return 40000;
  }
}

/**
 * Formats a 0-based protocol address into either `"0"` (`0-based`)
 * or standard Modicon `"40001"` (`1-based`).
 */
export function formatModbusAddress(
  zeroBasedAddress: number,
  functionCode: number,
  mode: AddressingMode = "0-based",
): string {
  const safeAddr = Math.max(0, Math.floor(Number(zeroBasedAddress) || 0));
  if (mode === "0-based") {
    return String(safeAddr);
  }
  const base = getModiconPrefixBase(functionCode);
  if (base === 0) {
    return String(safeAddr + 1).padStart(5, "0");
  }
  // Support extended 6-digit notation cleanly if offset >= 9999
  if (safeAddr >= 9999) {
    const extBase = base * 10;
    return String(extBase + safeAddr + 1);
  }
  return String(base + safeAddr + 1);
}

/**
 * Converts a user-entered address under the given addressing mode
 * back into a 0-based Modbus protocol address (`0..65535`).
 */
export function parseAddressForMode(
  inputValue: number,
  functionCode: number,
  mode: AddressingMode,
): number {
  const num = Math.floor(Number(inputValue) || 0);
  if (mode === "0-based") {
    return Math.max(0, Math.min(65535, num));
  }
  const base = getModiconPrefixBase(functionCode);
  if (base === 0) {
    return Math.max(0, Math.min(65535, num - 1));
  }
  if (num >= base * 10 + 1) {
    return Math.max(0, Math.min(65535, num - (base * 10 + 1)));
  }
  if (num >= base + 1) {
    return Math.max(0, Math.min(65535, num - (base + 1)));
  }
  return Math.max(0, Math.min(65535, num - 1));
}
