import type { ByteOrder, DecodeFormat } from "@/lib/modbus-decoder";
import type { ReadRange } from "@/types/modbus";
import type { DeviceAlias } from "@/types/project";
import { getRegKey } from "@/types/dashboard";

export type ProfileVerificationStatus =
  | "field-proven"
  | "community-tested"
  | "reference";

export interface DeviceProfileRegister {
  functionCode: 1 | 2 | 3 | 4;
  address: number;
  quantity: number;
  name: string;
  dataType: DecodeFormat;
  byteOrder: ByteOrder;
  unit: string;
  scale: number;
  offset?: number;
  writable?: boolean;
}

export interface DeviceProfile {
  id: string;
  manufacturer: string;
  model: string;
  category: string;
  verificationStatus: ProfileVerificationStatus;
  defaultBaudRate: number;
  defaultParity: "none" | "even" | "odd";
  manualReference: string;
  registers: DeviceProfileRegister[];
}

export const DEVICE_PROFILES: DeviceProfile[] = [
  {
    id: "eastron-sdm630",
    manufacturer: "Eastron",
    model: "SDM630",
    category: "3-Phase Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Eastron SDM630-Modbus V2 Protocol (FC04 Float32 ABCD)",
    registers: [
      { functionCode: 4, address: 0, quantity: 2, name: "Phase 1 Line-to-Neutral Volts", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 4, address: 6, quantity: 2, name: "Phase 1 Current", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 4, address: 12, quantity: 2, name: "Phase 1 Active Power", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 4, address: 52, quantity: 2, name: "Total System Power", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 4, address: 70, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
      { functionCode: 4, address: 72, quantity: 2, name: "Import Active Energy", dataType: "float32", byteOrder: "ABCD", unit: "kWh", scale: 1 },
    ],
  },
  {
    id: "schneider-pm5000",
    manufacturer: "Schneider Electric",
    model: "PM5000 Series",
    category: "Power Meter",
    verificationStatus: "reference",
    defaultBaudRate: 19200,
    defaultParity: "even",
    manualReference: "PM5100/PM5300/PM5500 Register List (FC03 Float32 ABCD, 0-based)",
    registers: [
      { functionCode: 3, address: 2999, quantity: 2, name: "Current A", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3027, quantity: 2, name: "Voltage L1-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3059, quantity: 2, name: "Active Power Total", dataType: "float32", byteOrder: "ABCD", unit: "kW", scale: 1 },
      { functionCode: 3, address: 3083, quantity: 2, name: "Power Factor Total", dataType: "float32", byteOrder: "ABCD", unit: "PF", scale: 1 },
      { functionCode: 3, address: 3109, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
    ],
  },
  {
    id: "abb-m4m",
    manufacturer: "ABB",
    model: "M4M Series",
    category: "Network Analyzer",
    verificationStatus: "reference",
    defaultBaudRate: 19200,
    defaultParity: "even",
    manualReference: "ABB M4M 20/30 Modbus Register Map (FC03 Float32 ABCD)",
    registers: [
      { functionCode: 3, address: 23296, quantity: 2, name: "Voltage L1-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 23310, quantity: 2, name: "Current L1", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 23328, quantity: 2, name: "Active Power Total", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 3, address: 23346, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
    ],
  },
  {
    id: "chint-dtsu666",
    manufacturer: "CHINT",
    model: "DTSU666",
    category: "3-Phase Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "CHINT DTSU666-H / DDSU666 Modbus-RTU Reference (FC03 Float32 ABCD)",
    registers: [
      { functionCode: 3, address: 8192, quantity: 2, name: "Phase A Voltage (x0.1V)", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 8198, quantity: 2, name: "Phase A Current (x0.001A)", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 0.001 },
      { functionCode: 3, address: 8204, quantity: 2, name: "Combined Active Power (x0.1W)", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 0.1 },
      { functionCode: 3, address: 8218, quantity: 2, name: "Grid Frequency (x0.01Hz)", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
      { functionCode: 3, address: 16384, quantity: 2, name: "Total Active Energy", dataType: "float32", byteOrder: "ABCD", unit: "kWh", scale: 1 },
    ],
  },
  {
    id: "acrel-apm",
    manufacturer: "Acrel",
    model: "APM Series",
    category: "Power Meter",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Acrel APM800/APM810 Modbus RTU Register Reference (FC03)",
    registers: [
      { functionCode: 3, address: 0, quantity: 1, name: "Phase A Voltage (x0.1V)", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 6, quantity: 1, name: "Phase A Current (x0.01A)", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 14, quantity: 2, name: "Total Active Power", dataType: "int32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 3, address: 32, quantity: 1, name: "Grid Frequency (x0.01Hz)", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
    ],
  },
];

export function getDeviceProfileById(id: string): DeviceProfile | undefined {
  return DEVICE_PROFILES.find((p) => p.id === id);
}

/**
 * Generates device alias, read ranges, and register aliases from a profile for a given Slave ID.
 */
export function buildWorkspaceFromProfile(
  profile: DeviceProfile,
  slaveId: number,
): {
  deviceAlias: DeviceAlias;
  readRanges: ReadRange[];
  registerAliases: Record<string, string>;
} {
  const deviceAlias: DeviceAlias = {
    slaveId,
    alias: `${profile.manufacturer} ${profile.model}`,
    description: profile.category,
    remark: `${profile.defaultBaudRate}bps / ${profile.defaultParity} · ${profile.verificationStatus}`,
  };

  const readRanges: ReadRange[] = [];
  const registerAliases: Record<string, string> = {};

  // Group contiguous or near-contiguous registers by functionCode (max gap 8, max span 40)
  const byFc = new Map<1 | 2 | 3 | 4, DeviceProfileRegister[]>();
  for (const reg of profile.registers) {
    const list = byFc.get(reg.functionCode) || [];
    list.push(reg);
    byFc.set(reg.functionCode, list);
  }

  for (const [fc, regs] of byFc.entries()) {
    const sorted = [...regs].sort((a, b) => a.address - b.address);
    let groupStart = sorted[0].address;
    let groupEnd = sorted[0].address + sorted[0].quantity;
    let groupRegs: DeviceProfileRegister[] = [sorted[0]];

    const flushGroup = () => {
      const rangeId = `profile-${profile.id}-s${slaveId}-fc${fc}-${groupStart}`;
      readRanges.push({
        id: rangeId,
        slaveAddress: slaveId,
        functionCode: fc,
        registerAddress: groupStart,
        quantity: groupEnd - groupStart,
        remark: `${profile.manufacturer} ${profile.model}`,
      });
      for (const r of groupRegs) {
        const regIndex = r.address - groupStart;
        const unitSuffix = r.unit ? ` [${r.unit}]` : "";
        registerAliases[getRegKey(slaveId, fc, groupStart, regIndex)] =
          `${r.name}${unitSuffix}`;
      }
    };

    for (let i = 1; i < sorted.length; i++) {
      const next = sorted[i];
      const nextEnd = next.address + next.quantity;
      if (next.address - groupEnd <= 10 && nextEnd - groupStart <= 60) {
        groupEnd = Math.max(groupEnd, nextEnd);
        groupRegs.push(next);
      } else {
        flushGroup();
        groupStart = next.address;
        groupEnd = nextEnd;
        groupRegs = [next];
      }
    }
    flushGroup();
  }

  return { deviceAlias, readRanges, registerAliases };
}
