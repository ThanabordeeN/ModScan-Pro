import type { ByteOrder, DecodeFormat } from "@/lib/modbus-decoder";
import type { ReadRange } from "@/types/modbus";
import type { DeviceAlias } from "@/types/project";
import { DashboardCard, getRegKey } from "@/types/dashboard";
import { getWindowItem, setWindowItem } from "@/lib/window-storage";

export type ProfileVerificationStatus =
  | "field-proven"
  | "community-tested"
  | "reference";

export type ProfileRegion = "global" | "thailand" | "industrial";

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
  firmwareNote?: string;
  sourceUrl?: string;
  tags?: string[];
  registers: DeviceProfileRegister[];
}

export const DEVICE_PROFILES: DeviceProfile[] = [
  // =========================================================================
  // 1. ENERGY & POWER METERS (Thailand & Global Field Standards)
  // =========================================================================
  {
    id: "eastron-sdm630",
    manufacturer: "Eastron",
    model: "SDM630",
    category: "3-Phase Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Eastron SDM630-Modbus V2 Protocol (FC04 Float32 ABCD)",
    tags: ["meter", "3-phase", "solar", "mdb"],
    registers: [
      { functionCode: 4, address: 0, quantity: 2, name: "Voltage L1-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 4, address: 2, quantity: 2, name: "Voltage L2-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 4, address: 4, quantity: 2, name: "Voltage L3-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 4, address: 6, quantity: 2, name: "Current L1", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 4, address: 8, quantity: 2, name: "Current L2", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 4, address: 10, quantity: 2, name: "Current L3", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 4, address: 52, quantity: 2, name: "Total System Power", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 4, address: 70, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
      { functionCode: 4, address: 72, quantity: 2, name: "Import Active Energy", dataType: "float32", byteOrder: "ABCD", unit: "kWh", scale: 1 },
    ],
  },
  {
    id: "eastron-sdm120",
    manufacturer: "Eastron",
    model: "SDM120-M",
    category: "1-Phase Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 2400,
    defaultParity: "none",
    manualReference: "Eastron SDM120-Modbus User Manual v1.0 (FC04 Float32 ABCD)",
    sourceUrl: "https://www.eastrongroup.com/eastrongroup/2025/03/22/eastronsdm120-musermanualv1.0.pdf",
    tags: ["meter", "1-phase", "solar", "ev"],
    registers: [
      { functionCode: 4, address: 0, quantity: 2, name: "Voltage", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 4, address: 6, quantity: 2, name: "Current", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 4, address: 12, quantity: 2, name: "Active Power", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 4, address: 30, quantity: 2, name: "Power Factor", dataType: "float32", byteOrder: "ABCD", unit: "PF", scale: 1 },
      { functionCode: 4, address: 70, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
      { functionCode: 4, address: 72, quantity: 2, name: "Import Active Energy", dataType: "float32", byteOrder: "ABCD", unit: "kWh", scale: 1 },
    ],
  },
  {
    id: "eastron-sdm230",
    manufacturer: "Eastron",
    model: "SDM230",
    category: "1-Phase Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Eastron SDM230-MODBUS Protocol (FC04 Float32 ABCD)",
    sourceUrl: "https://www.eastroneurope.com/images/uploads/products/protocol/SDM230-MODBUS_Protocol.pdf",
    tags: ["meter", "1-phase", "solar"],
    registers: [
      { functionCode: 4, address: 0, quantity: 2, name: "Voltage", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 4, address: 6, quantity: 2, name: "Current", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 4, address: 12, quantity: 2, name: "Active Power", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 4, address: 30, quantity: 2, name: "Power Factor", dataType: "float32", byteOrder: "ABCD", unit: "PF", scale: 1 },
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
    tags: ["meter", "3-phase", "mdb", "bms"],
    registers: [
      { functionCode: 3, address: 2999, quantity: 2, name: "Current A", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3001, quantity: 2, name: "Current B", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3003, quantity: 2, name: "Current C", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3027, quantity: 2, name: "Voltage L1-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3029, quantity: 2, name: "Voltage L2-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3031, quantity: 2, name: "Voltage L3-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3059, quantity: 2, name: "Active Power Total", dataType: "float32", byteOrder: "ABCD", unit: "kW", scale: 1 },
      { functionCode: 3, address: 3083, quantity: 2, name: "Power Factor Total", dataType: "float32", byteOrder: "ABCD", unit: "PF", scale: 1 },
      { functionCode: 3, address: 3109, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
    ],
  },
  {
    id: "schneider-pm2200",
    manufacturer: "Schneider Electric",
    model: "EasyLogic PM2100/PM2200",
    category: "Power Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 19200,
    defaultParity: "even",
    manualReference: "EasyLogic PM2100/PM2200/EM6400NG Modbus Register Map (FC03 Float32 ABCD, 0-based)",
    tags: ["meter", "3-phase", "thailand", "mdb"],
    registers: [
      { functionCode: 3, address: 2999, quantity: 2, name: "Current Phase A", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3001, quantity: 2, name: "Current Phase B", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3003, quantity: 2, name: "Current Phase C", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 3019, quantity: 2, name: "Voltage L1-L2", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3027, quantity: 2, name: "Voltage L1-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3029, quantity: 2, name: "Voltage L2-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3031, quantity: 2, name: "Voltage L3-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3059, quantity: 2, name: "Active Power Total", dataType: "float32", byteOrder: "ABCD", unit: "kW", scale: 1 },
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
    tags: ["meter", "3-phase", "analyzer"],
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
    firmwareNote: "Some OEM inverter-bundled DTSU666 firmware versions scale power/current differently or use 4800 bps. Verify live L1 Voltage on Read & Poll.",
    tags: ["meter", "3-phase", "solar", "thailand"],
    registers: [
      { functionCode: 3, address: 8192, quantity: 2, name: "Phase A Voltage (x0.1V)", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 8198, quantity: 2, name: "Phase A Current (x0.001A)", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 0.001 },
      { functionCode: 3, address: 8204, quantity: 2, name: "Combined Active Power (x0.1W)", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 0.1 },
      { functionCode: 3, address: 8218, quantity: 2, name: "Grid Frequency (x0.01Hz)", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
      { functionCode: 3, address: 16384, quantity: 2, name: "Total Active Energy", dataType: "float32", byteOrder: "ABCD", unit: "kWh", scale: 1 },
    ],
  },
  {
    id: "chint-ddsu666",
    manufacturer: "CHINT",
    model: "DDSU666",
    category: "1-Phase Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "CHINT DDSU666 Single-Phase DIN Meter Appendix A (FC03 Float32 ABCD)",
    tags: ["meter", "1-phase", "solar", "thailand"],
    registers: [
      { functionCode: 3, address: 8192, quantity: 2, name: "Voltage", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 8194, quantity: 2, name: "Current", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 8196, quantity: 2, name: "Active Power", dataType: "float32", byteOrder: "ABCD", unit: "kW", scale: 1 },
      { functionCode: 3, address: 8198, quantity: 2, name: "Reactive Power", dataType: "float32", byteOrder: "ABCD", unit: "kvar", scale: 1 },
      { functionCode: 3, address: 8206, quantity: 2, name: "Frequency", dataType: "float32", byteOrder: "ABCD", unit: "Hz", scale: 1 },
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
    tags: ["meter", "3-phase", "mdb"],
    registers: [
      { functionCode: 3, address: 0, quantity: 1, name: "Phase A Voltage (x0.1V)", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 6, quantity: 1, name: "Phase A Current (x0.01A)", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 14, quantity: 2, name: "Total Active Power", dataType: "int32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 3, address: 32, quantity: 1, name: "Grid Frequency (x0.01Hz)", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
    ],
  },
  {
    id: "acrel-adw300",
    manufacturer: "Acrel",
    model: "ADW300",
    category: "3-Phase IoT Energy Meter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Acrel ADW300 Wireless / RS485 Metering Protocol (FC03)",
    tags: ["meter", "3-phase", "solar", "iot"],
    registers: [
      { functionCode: 3, address: 26, quantity: 1, name: "Current Phase A (x0.01A)", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 27, quantity: 1, name: "Current Phase B (x0.01A)", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 28, quantity: 1, name: "Current Phase C (x0.01A)", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 36, quantity: 2, name: "Total Active Power", dataType: "int32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 3, address: 62, quantity: 2, name: "Forward Active Energy (x0.01kWh)", dataType: "int32", byteOrder: "ABCD", unit: "kWh", scale: 0.01 },
    ],
  },
  {
    id: "siemens-pac3220",
    manufacturer: "Siemens",
    model: "SENTRON PAC3120/3220",
    category: "Power Meter",
    verificationStatus: "reference",
    defaultBaudRate: 19200,
    defaultParity: "none",
    manualReference: "Siemens SENTRON PAC3120/PAC3220 Manual (FC03 Float32 ABCD)",
    sourceUrl: "https://assets.new.siemens.com/siemens/assets/api/uuid:cef05f04-c5a7-4abe-a720-0cfa4b8554e6/PAC-3120-3220-Manual.pdf",
    tags: ["meter", "3-phase", "siemens", "factory"],
    registers: [
      { functionCode: 3, address: 1, quantity: 2, name: "Voltage L1-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 3, quantity: 2, name: "Voltage L2-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 5, quantity: 2, name: "Voltage L3-N", dataType: "float32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 13, quantity: 2, name: "Current L1", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 15, quantity: 2, name: "Current L2", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 17, quantity: 2, name: "Current L3", dataType: "float32", byteOrder: "ABCD", unit: "A", scale: 1 },
      { functionCode: 3, address: 25, quantity: 2, name: "Active Power L1", dataType: "float32", byteOrder: "ABCD", unit: "W", scale: 1 },
    ],
  },
  {
    id: "carlo-gavazzi-em24",
    manufacturer: "Carlo Gavazzi",
    model: "EM24-IS",
    category: "3-Phase Energy Analyzer",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Carlo Gavazzi EM24-IS Communication Protocol (FC04 Int32 CDAB)",
    sourceUrl: "https://www.gavazziautomation.com/fileadmin/images/PIM/OTHERSTUFF/COMPRO/EM24_IS_CP.pdf",
    tags: ["meter", "3-phase", "cdab"],
    registers: [
      { functionCode: 4, address: 0, quantity: 2, name: "Voltage L1-N (x0.1V)", dataType: "int32", byteOrder: "CDAB", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 2, quantity: 2, name: "Voltage L2-N (x0.1V)", dataType: "int32", byteOrder: "CDAB", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 4, quantity: 2, name: "Voltage L3-N (x0.1V)", dataType: "int32", byteOrder: "CDAB", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 12, quantity: 2, name: "Current L1 (x0.001A)", dataType: "int32", byteOrder: "CDAB", unit: "A", scale: 0.001 },
      { functionCode: 4, address: 40, quantity: 2, name: "Active Power Total (x0.1W)", dataType: "int32", byteOrder: "CDAB", unit: "W", scale: 0.1 },
      { functionCode: 4, address: 55, quantity: 1, name: "Frequency (x0.1Hz)", dataType: "int16", byteOrder: "ABCD", unit: "Hz", scale: 0.1 },
      { functionCode: 4, address: 62, quantity: 2, name: "Import Energy Total (x0.1kWh)", dataType: "int32", byteOrder: "CDAB", unit: "kWh", scale: 0.1 },
    ],
  },
  {
    id: "socomec-diris-a40",
    manufacturer: "Socomec",
    model: "DIRIS A-40",
    category: "Power Analyzer",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Socomec DIRIS A-40 Modbus Communication Table (FC03 UInt32 ABCD)",
    sourceUrl: "https://www.socomec.fr/sites/default/files/2021-05/DIRIS-A-40_COMMUNICATION-TABLE_2019-03_CMT_EN.html",
    tags: ["meter", "3-phase", "socomec"],
    registers: [
      { functionCode: 3, address: 12289, quantity: 2, name: "Nominal Voltage", dataType: "uint32", byteOrder: "ABCD", unit: "V", scale: 1 },
      { functionCode: 3, address: 12291, quantity: 1, name: "Nominal Frequency", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 1 },
      { functionCode: 3, address: 36867, quantity: 2, name: "System Ph-N Voltage (x0.01V)", dataType: "uint32", byteOrder: "ABCD", unit: "V", scale: 0.01 },
    ],
  },

  // =========================================================================
  // 2. SOLAR INVERTERS (Rooftop & Commercial C&I)
  // =========================================================================
  {
    id: "huawei-sun2000",
    manufacturer: "Huawei",
    model: "SUN2000 (KTL Series)",
    category: "Solar Inverter",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Huawei Solar Inverter Modbus Interface Definitions V3.0 (FC03 ABCD)",
    firmwareNote: "RTU factory baud is 9600 8N1 (TCP SmartDongle defaults to port 502 with unit ID 1). Requires Modbus-TCP enabled in FusionSolar.",
    tags: ["solar", "inverter", "thailand", "rooftop"],
    registers: [
      { functionCode: 3, address: 32016, quantity: 1, name: "PV1 Voltage", dataType: "int16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 32017, quantity: 1, name: "PV1 Current", dataType: "int16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 32064, quantity: 2, name: "DC Input Power", dataType: "int32", byteOrder: "ABCD", unit: "kW", scale: 0.001 },
      { functionCode: 3, address: 32069, quantity: 1, name: "Grid Voltage L1-N", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 32070, quantity: 1, name: "Grid Voltage L2-N", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 32071, quantity: 1, name: "Grid Voltage L3-N", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 32080, quantity: 2, name: "Active Power", dataType: "int32", byteOrder: "ABCD", unit: "kW", scale: 0.001 },
      { functionCode: 3, address: 32085, quantity: 1, name: "Grid Frequency", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
      { functionCode: 3, address: 32087, quantity: 1, name: "Internal Temp", dataType: "int16", byteOrder: "ABCD", unit: "°C", scale: 0.1 },
      { functionCode: 3, address: 32114, quantity: 2, name: "Daily Energy Yield", dataType: "uint32", byteOrder: "ABCD", unit: "kWh", scale: 0.01 },
    ],
  },
  {
    id: "sungrow-sg",
    manufacturer: "Sungrow",
    model: "SG String Inverter",
    category: "Solar Inverter",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Sungrow String Inverter Communication Protocol v1.1.53 (FC04 CDAB)",
    tags: ["solar", "inverter", "thailand"],
    registers: [
      { functionCode: 4, address: 5001, quantity: 1, name: "Nominal Active Power", dataType: "uint16", byteOrder: "ABCD", unit: "kW", scale: 0.1 },
      { functionCode: 4, address: 5003, quantity: 1, name: "Daily Energy Yield", dataType: "uint16", byteOrder: "ABCD", unit: "kWh", scale: 0.1 },
      { functionCode: 4, address: 5004, quantity: 2, name: "Total Energy Yield", dataType: "uint32", byteOrder: "CDAB", unit: "kWh", scale: 1 },
      { functionCode: 4, address: 5011, quantity: 1, name: "MPPT 1 Voltage", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 5012, quantity: 1, name: "MPPT 1 Current", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.1 },
    ],
  },
  {
    id: "growatt-min-mod",
    manufacturer: "Growatt",
    model: "MIN / MIC / MOD Series",
    category: "Solar Inverter",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Growatt Inverters 3000 Register Range (FC04 ABCD)",
    tags: ["solar", "inverter", "thailand"],
    registers: [
      { functionCode: 4, address: 3000, quantity: 1, name: "Inverter Status", dataType: "uint16", byteOrder: "ABCD", unit: "", scale: 1 },
      { functionCode: 4, address: 3003, quantity: 1, name: "PV1 Voltage", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 3004, quantity: 1, name: "PV1 Current", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.1 },
      { functionCode: 4, address: 3025, quantity: 1, name: "Grid Frequency", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
      { functionCode: 4, address: 3026, quantity: 1, name: "Grid Voltage L1", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 3027, quantity: 1, name: "Grid Current L1", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.1 },
    ],
  },
  {
    id: "solis-grid",
    manufacturer: "Solis",
    model: "S5 / S6 Grid-Connected",
    category: "Solar Inverter",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Solis Grid-Connected Inverter Modbus Map (FC04 ABCD)",
    tags: ["solar", "inverter", "thailand"],
    registers: [
      { functionCode: 4, address: 3004, quantity: 2, name: "Active Power", dataType: "int32", byteOrder: "ABCD", unit: "W", scale: 1 },
      { functionCode: 4, address: 3008, quantity: 2, name: "Total Energy", dataType: "uint32", byteOrder: "ABCD", unit: "kWh", scale: 1 },
      { functionCode: 4, address: 3021, quantity: 1, name: "DC Voltage 1", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 4, address: 3022, quantity: 1, name: "DC Current 1", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.1 },
    ],
  },
  {
    id: "deye-sunsynk",
    manufacturer: "Deye / Sunsynk",
    model: "Hybrid Inverter Series",
    category: "Hybrid Solar Inverter",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Deye / Sunsynk Hybrid Modbus Protocol V118 (FC03 ABCD)",
    tags: ["solar", "hybrid", "battery", "thailand"],
    registers: [
      { functionCode: 3, address: 59, quantity: 1, name: "Run State", dataType: "uint16", byteOrder: "ABCD", unit: "", scale: 1 },
      { functionCode: 3, address: 60, quantity: 1, name: "Day Active Energy", dataType: "int16", byteOrder: "ABCD", unit: "kWh", scale: 0.1 },
      { functionCode: 3, address: 63, quantity: 2, name: "Total Active Energy", dataType: "int32", byteOrder: "ABCD", unit: "kWh", scale: 0.1 },
      { functionCode: 3, address: 79, quantity: 1, name: "Grid Frequency", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
    ],
  },

  // =========================================================================
  // 3. VFDs / MOTOR DRIVES (Factory & HVAC Chillers)
  // =========================================================================
  {
    id: "abb-acs580",
    manufacturer: "ABB",
    model: "ACS580 / ACH580",
    category: "VFD / Motor Drive",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "ABB ACS580 / ACH580 Embedded Fieldbus Modbus Map (FC03 Int32 CDAB)",
    tags: ["vfd", "hvac", "chiller", "drive"],
    registers: [
      { functionCode: 3, address: 4, quantity: 1, name: "Status Word", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1 },
      { functionCode: 3, address: 20212, quantity: 2, name: "Output Frequency", dataType: "int32", byteOrder: "CDAB", unit: "Hz", scale: 0.01 },
      { functionCode: 3, address: 20214, quantity: 2, name: "Motor Current", dataType: "uint32", byteOrder: "CDAB", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 20222, quantity: 2, name: "DC Bus Voltage", dataType: "uint32", byteOrder: "CDAB", unit: "V", scale: 0.01 },
      { functionCode: 3, address: 20226, quantity: 2, name: "Output Voltage", dataType: "uint32", byteOrder: "CDAB", unit: "V", scale: 1 },
    ],
  },
  {
    id: "delta-ms300",
    manufacturer: "Delta",
    model: "MS300 Series",
    category: "VFD / Motor Drive",
    verificationStatus: "reference",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Delta MS300 AC Motor Drive Modbus RTU Map (FC03 UInt16 ABCD)",
    tags: ["vfd", "drive", "factory", "thailand"],
    registers: [
      { functionCode: 3, address: 8193, quantity: 1, name: "Frequency Command", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01, writable: true },
      { functionCode: 3, address: 8450, quantity: 1, name: "Frequency Command Readback", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
      { functionCode: 3, address: 8451, quantity: 1, name: "Output Frequency", dataType: "uint16", byteOrder: "ABCD", unit: "Hz", scale: 0.01 },
      { functionCode: 3, address: 8452, quantity: 1, name: "Output Current", dataType: "uint16", byteOrder: "ABCD", unit: "A", scale: 0.01 },
      { functionCode: 3, address: 8453, quantity: 1, name: "DC Bus Voltage", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
      { functionCode: 3, address: 8454, quantity: 1, name: "Output Voltage", dataType: "uint16", byteOrder: "ABCD", unit: "V", scale: 0.1 },
    ],
  },

  // =========================================================================
  // 4. RS-485 SENSORS & I/O (Smart Farm, HVAC Cleanroom, Factory Automation)
  // =========================================================================
  {
    id: "xy-md02",
    manufacturer: "OEM / SHT20",
    model: "XY-MD02 Temp & Humidity",
    category: "RS-485 Environment Sensor",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "XY-MD02 SHT20 Modbus RTU Sensor Protocol (FC04 Addr 0x0001-0x0002)",
    firmwareNote: "Some XY-MD02 board revisions map Temp/Humidity at 0x0000–0x0001 instead of 0x0001–0x0002, or default to 9600 bps with DIP/reg ID.",
    tags: ["sensor", "temp", "humidity", "hvac", "thailand"],
    registers: [
      { functionCode: 4, address: 1, quantity: 1, name: "Temperature", dataType: "int16", byteOrder: "ABCD", unit: "°C", scale: 0.1 },
      { functionCode: 4, address: 2, quantity: 1, name: "Relative Humidity", dataType: "uint16", byteOrder: "ABCD", unit: "%RH", scale: 0.1 },
    ],
  },
  {
    id: "jxct-soil-npk",
    manufacturer: "JXCT",
    model: "JXBS-3001 Soil 7-in-1 (NPK/EC/pH)",
    category: "Smart Farm Soil Sensor",
    verificationStatus: "community-tested",
    defaultBaudRate: 4800,
    defaultParity: "none",
    manualReference: "JXCT JXBS-3001-NPK-RS Modbus RTU Register Map (FC03)",
    tags: ["sensor", "soil", "npk", "agriculture", "thailand"],
    registers: [
      { functionCode: 3, address: 6, quantity: 1, name: "Soil pH (x0.01)", dataType: "uint16", byteOrder: "ABCD", unit: "pH", scale: 0.01 },
      { functionCode: 3, address: 18, quantity: 1, name: "Soil Moisture", dataType: "uint16", byteOrder: "ABCD", unit: "%", scale: 0.1 },
      { functionCode: 3, address: 19, quantity: 1, name: "Soil Temperature", dataType: "int16", byteOrder: "ABCD", unit: "°C", scale: 0.1 },
      { functionCode: 3, address: 21, quantity: 1, name: "Soil Conductivity (EC)", dataType: "uint16", byteOrder: "ABCD", unit: "µS/cm", scale: 1 },
      { functionCode: 3, address: 30, quantity: 1, name: "Soil Nitrogen (N)", dataType: "uint16", byteOrder: "ABCD", unit: "mg/kg", scale: 1 },
      { functionCode: 3, address: 31, quantity: 1, name: "Soil Phosphorus (P)", dataType: "uint16", byteOrder: "ABCD", unit: "mg/kg", scale: 1 },
      { functionCode: 3, address: 32, quantity: 1, name: "Soil Potassium (K)", dataType: "uint16", byteOrder: "ABCD", unit: "mg/kg", scale: 1 },
    ],
  },
  {
    id: "generic-soil-4in1",
    manufacturer: "OEM RS-485",
    model: "4-in-1 Soil Sensor (Moisture/Temp/EC/pH)",
    category: "Smart Farm Soil Sensor",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Standard OEM 4-in-1 RS485 Soil Probe Map (FC03 Addr 0x0000-0x0003)",
    firmwareNote: "Check vendor label: many OEM soil probes ship at 4800 bps 8N1 instead of 9600 bps, and may swap EC (0x0002) and pH (0x0003).",
    tags: ["sensor", "soil", "ph", "ec", "thailand"],
    registers: [
      { functionCode: 3, address: 0, quantity: 1, name: "Soil Moisture", dataType: "uint16", byteOrder: "ABCD", unit: "%", scale: 0.1 },
      { functionCode: 3, address: 1, quantity: 1, name: "Soil Temperature", dataType: "int16", byteOrder: "ABCD", unit: "°C", scale: 0.1 },
      { functionCode: 3, address: 2, quantity: 1, name: "Soil EC", dataType: "uint16", byteOrder: "ABCD", unit: "µS/cm", scale: 1 },
      { functionCode: 3, address: 3, quantity: 1, name: "Soil pH", dataType: "uint16", byteOrder: "ABCD", unit: "pH", scale: 0.1 },
    ],
  },
  {
    id: "waveshare-rtu-relay",
    manufacturer: "Waveshare",
    model: "Modbus RTU Relay (8-Ch)",
    category: "Relay & Digital I/O",
    verificationStatus: "community-tested",
    defaultBaudRate: 9600,
    defaultParity: "none",
    manualReference: "Waveshare Modbus RTU Relay Wiki Protocol (FC01 Coils 0..7)",
    sourceUrl: "https://www.waveshare.com/wiki/Modbus_RTU_Relay",
    tags: ["relay", "io", "coil", "automation"],
    registers: [
      { functionCode: 1, address: 0, quantity: 1, name: "Relay 1", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 1, quantity: 1, name: "Relay 2", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 2, quantity: 1, name: "Relay 3", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 3, quantity: 1, name: "Relay 4", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 4, quantity: 1, name: "Relay 5", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 5, quantity: 1, name: "Relay 6", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 6, quantity: 1, name: "Relay 7", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
      { functionCode: 1, address: 7, quantity: 1, name: "Relay 8", dataType: "bitfield", byteOrder: "ABCD", unit: "", scale: 1, writable: true },
    ],
  },
];

const CUSTOM_PROFILES_STORAGE_KEY = "modscan_custom_profiles";
const SLAVE_PROFILE_BINDINGS_KEY = "modscan_slave_profile_bindings";

export function getStoredCustomProfiles(): DeviceProfile[] {
  if (typeof window === "undefined") return [];
  const raw = getWindowItem(CUSTOM_PROFILES_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredCustomProfile(profile: DeviceProfile): DeviceProfile[] {
  const existing = getStoredCustomProfiles().filter((p) => p.id !== profile.id);
  const next = [...existing, profile];
  if (typeof window !== "undefined") {
    setWindowItem(CUSTOM_PROFILES_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function getAllAvailableProfiles(): DeviceProfile[] {
  const custom = getStoredCustomProfiles();
  if (custom.length === 0) return DEVICE_PROFILES;
  const customIds = new Set(custom.map((c) => c.id));
  return [...DEVICE_PROFILES.filter((p) => !customIds.has(p.id)), ...custom];
}

export function getSlaveProfileBindings(): Record<number, string> {
  if (typeof window === "undefined") return {};
  const raw = getWindowItem(SLAVE_PROFILE_BINDINGS_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function setSlaveProfileBinding(slaveId: number, profileId: string): Record<number, string> {
  const current = getSlaveProfileBindings();
  const next = { ...current, [slaveId]: profileId };
  if (typeof window !== "undefined") {
    setWindowItem(SLAVE_PROFILE_BINDINGS_KEY, JSON.stringify(next));
  }
  return next;
}

export function clearSlaveProfileBinding(slaveId: number): Record<number, string> {
  const current = getSlaveProfileBindings();
  const next = { ...current };
  delete next[slaveId];
  if (typeof window !== "undefined") {
    setWindowItem(SLAVE_PROFILE_BINDINGS_KEY, JSON.stringify(next));
  }
  return next;
}

export function getDeviceProfileById(id: string): DeviceProfile | undefined {
  return getAllAvailableProfiles().find((p) => p.id === id);
}

function mapMbmapByteOrder(byteOrder?: string, wordOrder?: string): ByteOrder {
  const b = (byteOrder || "big").toLowerCase();
  const w = (wordOrder || "big").toLowerCase();
  if (b === "big" && w === "big") return "ABCD";
  if (b === "big" && w === "little") return "CDAB";
  if (b === "little" && w === "big") return "BADC";
  if (b === "little" && w === "little") return "DCBA";
  return "ABCD";
}

function mapMbmapDataType(rawType?: string): { dataType: DecodeFormat; quantity: number } | null {
  const t = (rawType || "").toLowerCase();
  if (t === "float32" || t === "float") return { dataType: "float32", quantity: 2 };
  if (t === "float64" || t === "double") return { dataType: "float64", quantity: 4 };
  if (t === "int32" || t === "s32") return { dataType: "int32", quantity: 2 };
  if (t === "uint32" || t === "u32") return { dataType: "uint32", quantity: 2 };
  if (t === "int16" || t === "s16") return { dataType: "int16", quantity: 1 };
  if (t === "uint16" || t === "u16") return { dataType: "uint16", quantity: 1 };
  if (t === "bool" || t === "boolean" || t === "coil") return { dataType: "bitfield", quantity: 1 };
  if (t === "string" || t === "ascii") return { dataType: "ascii", quantity: 8 };
  return null;
}

function parseMbmapAddress(addr: unknown, baseOffset: number): number | null {
  if (typeof addr === "number" && Number.isFinite(addr)) {
    return Math.max(0, Math.floor(addr - baseOffset));
  }
  if (typeof addr === "string") {
    const trimmed = addr.trim();
    const parsed = trimmed.toLowerCase().startsWith("0x")
      ? parseInt(trimmed, 16)
      : Number(trimmed);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.floor(parsed - baseOffset));
    }
  }
  return null;
}

/**
 * Parses an open-source `.mbmap.json` (CC0-1.0 from `nobrega8/mbmap-library`)
 * into a native ModScan `DeviceProfile`.
 */
export function parseMbmapJson(jsonText: string): DeviceProfile {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.registers)) {
    throw new Error("Invalid .mbmap.json format: missing registers array");
  }

  const vendor = String(parsed.vendor || "Custom").trim();
  const model = String(parsed.model || "Imported Device").trim();
  const slug = `${vendor}-${model}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const defaultOrder = mapMbmapByteOrder(
    parsed.byte_order as string | undefined,
    parsed.word_order as string | undefined,
  );
  const addressBase = Number(parsed.address_base) === 1 ? 1 : 0;

  const registers: DeviceProfileRegister[] = [];
  const seenKeys = new Set<string>();

  for (const raw of parsed.registers as Array<Record<string, unknown>>) {
    const area = String(raw.area || "holding").toLowerCase();
    let fc: 1 | 2 | 3 | 4 = 3;
    if (area === "coil") fc = 1;
    else if (area === "discrete" || area === "discrete_input") fc = 2;
    else if (area === "input") fc = 4;
    else if (area === "holding") fc = 3;
    else continue;

    const address = parseMbmapAddress(raw.address, addressBase);
    if (address === null) continue;

    const mappedType = mapMbmapDataType(raw.type as string | undefined);
    if (!mappedType) continue;

    const quantity =
      typeof raw.length === "number" && raw.length > 0
        ? Math.min(32, Math.floor(raw.length))
        : mappedType.quantity;

    const regOrder =
      raw.byte_order || raw.word_order
        ? mapMbmapByteOrder(
            (raw.byte_order as string | undefined) || (parsed.byte_order as string | undefined),
            (raw.word_order as string | undefined) || (parsed.word_order as string | undefined),
          )
        : defaultOrder;

    const dedupeKey = `${fc}:${address}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const scale = typeof raw.scale === "number" && Number.isFinite(raw.scale) ? raw.scale : 1;
    const offset = typeof raw.offset === "number" && Number.isFinite(raw.offset) ? raw.offset : 0;
    const access = String(raw.access || "R").toUpperCase();

    registers.push({
      functionCode: fc,
      address,
      quantity,
      name: String(raw.name || `Reg ${address}`).trim(),
      dataType: mappedType.dataType,
      byteOrder: regOrder,
      unit: String(raw.unit || "").trim(),
      scale,
      ...(offset !== 0 ? { offset } : {}),
      ...(access.includes("W") ? { writable: true } : {}),
    });

    if (registers.length >= 64) break;
  }

  if (registers.length === 0) {
    throw new Error("No supported Modbus registers found in .mbmap.json file");
  }

  const sources = Array.isArray(parsed.sources) ? (parsed.sources as Array<Record<string, unknown>>) : [];
  const sourceUrl = sources[0]?.url ? String(sources[0].url) : undefined;
  const serial = (parsed.serial as Record<string, unknown> | undefined) || {};
  const baudRate = Number(serial.baud_rate || parsed.baud || 9600);
  const rawParity = String(serial.parity || "none").toLowerCase();
  const defaultParity: "none" | "even" | "odd" =
    rawParity === "even" || rawParity === "odd" ? rawParity : "none";

  return {
    id: `mbmap-${slug || Date.now()}`,
    manufacturer: vendor,
    model,
    category: String(parsed.description || "Imported mbmap Device").slice(0, 60),
    verificationStatus: "community-tested",
    defaultBaudRate: Number.isFinite(baudRate) && baudRate > 0 ? baudRate : 9600,
    defaultParity,
    manualReference: String(parsed.source || `${vendor} ${model} (.mbmap.json)`),
    ...(sourceUrl ? { sourceUrl } : {}),
    registers,
  };
}

/**
 * Generates device alias, read ranges, register aliases, and pre-calibrated DashboardCards
 * (with decodeFormat, byteOrder, scaleFactor, scaleOffset, and unit) from a profile.
 */
export function buildWorkspaceFromProfile(
  profile: DeviceProfile,
  slaveId: number,
  options?: { preserveExistingAlias?: string },
): {
  deviceAlias: DeviceAlias;
  readRanges: ReadRange[];
  dashboardCards: DashboardCard[];
  registerAliases: Record<string, string>;
} {
  const existingName = options?.preserveExistingAlias?.trim();
  const deviceAlias: DeviceAlias = {
    slaveId,
    alias: existingName || `${profile.manufacturer} ${profile.model}`,
    description: profile.category,
    remark: `${profile.defaultBaudRate}bps / ${profile.defaultParity} · ${profile.verificationStatus}`,
  };

  const readRanges: ReadRange[] = [];
  const dashboardCards: DashboardCard[] = [];
  const registerAliases: Record<string, string> = {};

  // Group ReadRanges & DashboardCards 1-to-1 by matching card-level decode/scale signature
  // so every card on /read renders calibrated engineering values without duplicate alias keys.
  const bySignature = new Map<string, DeviceProfileRegister[]>();
  for (const reg of profile.registers) {
    const sig = [
      reg.functionCode,
      reg.dataType,
      reg.byteOrder,
      reg.scale,
      reg.offset ?? 0,
      reg.unit,
    ].join("|");
    const list = bySignature.get(sig) || [];
    list.push(reg);
    bySignature.set(sig, list);
  }

  for (const regs of bySignature.values()) {
    const sorted = [...regs].sort((a, b) => a.address - b.address);
    let cardStart = sorted[0].address;
    let cardEnd = sorted[0].address + sorted[0].quantity;
    let cardRegs: DeviceProfileRegister[] = [sorted[0]];

    const flushCard = () => {
      const cardId = `profile-${profile.id}-s${slaveId}-fc${cardRegs[0].functionCode}-${cardStart}`;
      const first = cardRegs[0];
      const quantity = cardEnd - cardStart;
      const cardTitle =
        cardRegs.length === 1
          ? first.name
          : `${profile.model} · ${first.unit || first.dataType} (${cardStart}–${cardEnd - 1})`;

      readRanges.push({
        id: cardId,
        slaveAddress: slaveId,
        functionCode: first.functionCode,
        registerAddress: cardStart,
        quantity,
        remark: `${profile.manufacturer} ${profile.model}`,
      });

      dashboardCards.push({
        cardId,
        name: cardTitle,
        slaveAddress: slaveId,
        functionCode: first.functionCode,
        registerAddress: cardStart,
        quantity,
        decodeFormat: first.dataType,
        byteOrder: first.byteOrder,
        scaleFactor: first.scale,
        scaleOffset: first.offset ?? 0,
        unit: first.unit,
      });

      for (const r of cardRegs) {
        const regIndex = r.address - cardStart;
        const unitSuffix = r.unit ? ` [${r.unit}]` : "";
        registerAliases[getRegKey(slaveId, r.functionCode, cardStart, regIndex)] =
          `${r.name}${unitSuffix}`;
      }
    };

    for (let i = 1; i < sorted.length; i++) {
      const next = sorted[i];
      const nextEnd = next.address + next.quantity;
      if (next.address - cardEnd <= 8 && nextEnd - cardStart <= 32) {
        cardEnd = Math.max(cardEnd, nextEnd);
        cardRegs.push(next);
      } else {
        flushCard();
        cardStart = next.address;
        cardEnd = nextEnd;
        cardRegs = [next];
      }
    }
    flushCard();
  }

  return { deviceAlias, readRanges, dashboardCards, registerAliases };
}

/**
 * Replaces any previous profile-generated ranges/cards for a given Slave ID
 * while preserving user-created custom ranges/cards and other Slave IDs.
 */
export function mergeProfileIntoWorkspace(
  profile: DeviceProfile,
  slaveId: number,
  current: {
    readRanges: ReadRange[];
    dashboardCards: DashboardCard[];
    registerAliases: Record<string, string>;
    existingAlias?: string;
  },
): {
  deviceAlias: DeviceAlias;
  readRanges: ReadRange[];
  dashboardCards: DashboardCard[];
  registerAliases: Record<string, string>;
} {
  const built = buildWorkspaceFromProfile(profile, slaveId, {
    preserveExistingAlias: current.existingAlias,
  });

  const slaveProfilePrefix = new RegExp(`^profile-.+-s${slaveId}-fc`);
  const filteredRanges = current.readRanges.filter(
    (r) => !slaveProfilePrefix.test(r.id),
  );
  const filteredCards = current.dashboardCards.filter(
    (c) => !slaveProfilePrefix.test(c.cardId),
  );

  return {
    deviceAlias: built.deviceAlias,
    readRanges: [...filteredRanges, ...built.readRanges],
    dashboardCards: [...filteredCards, ...built.dashboardCards],
    registerAliases: {
      ...current.registerAliases,
      ...built.registerAliases,
    },
  };
}

/**
 * Removes profile-generated ranges and cards for a given Slave ID while
 * preserving manually configured cards and other Slave IDs.
 */
export function removeProfileFromWorkspace(
  slaveId: number,
  current: {
    readRanges: ReadRange[];
    dashboardCards: DashboardCard[];
  },
): {
  readRanges: ReadRange[];
  dashboardCards: DashboardCard[];
} {
  const slaveProfilePrefix = new RegExp(`^profile-.+-s${slaveId}-fc`);
  return {
    readRanges: current.readRanges.filter((r) => !slaveProfilePrefix.test(r.id)),
    dashboardCards: current.dashboardCards.filter((c) => !slaveProfilePrefix.test(c.cardId)),
  };
}
