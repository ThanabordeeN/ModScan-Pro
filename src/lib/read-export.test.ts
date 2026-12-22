import {
  extractReadCardRows,
  buildReadSnapshotCsv,
  toLoggerEntries,
} from "./read-export";
import type { DashboardCard } from "@/types/dashboard";

describe("read-export", () => {
  const baseCards: DashboardCard[] = [
    {
      cardId: "card-1",
      name: "Main Meter",
      slaveAddress: 1,
      functionCode: 3,
      registerAddress: 0,
      quantity: 2,
      decodeFormat: "int16",
      byteOrder: "ABCD",
      scaleFactor: 0.1,
      scaleOffset: 0,
      unit: "V",
    },
    {
      cardId: "card-2",
      name: "Power Float",
      slaveAddress: 2,
      functionCode: 4,
      registerAddress: 10,
      quantity: 2,
      decodeFormat: "float32",
      byteOrder: "ABCD",
      scaleFactor: 1,
      scaleOffset: 0,
      unit: "kW",
    },
  ];

  test("extracts decoded and scaled rows for single and multi-register cards", () => {
    const rows = extractReadCardRows(
      baseCards,
      {
        "card-1": {
          success: true,
          data: [2305, 500],
          error: null,
          lastUpdated: "2026-12-22T05:00:00.000Z",
        },
        "card-2": {
          success: true,
          data: [0x4120, 0x0000], // Float32 = 10
          error: null,
          lastUpdated: "2026-12-22T05:00:01.000Z",
        },
      },
      { "1-3-0-0": "Voltage L1", "2-4-10-0": "Active Power" },
      [{ slaveId: 1, alias: "MDB-1" }],
    );

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      cardName: "Main Meter",
      slaveId: 1,
      deviceAlias: "MDB-1",
      address: 0,
      registerAlias: "Voltage L1",
      rawValue: 2305,
      scaledValue: 230.5,
      unit: "V",
      displayValue: "230.5 V",
    });
    expect(rows[2]).toMatchObject({
      cardName: "Power Float",
      slaveId: 2,
      functionCode: 4,
      address: 10,
      registerAlias: "Active Power",
      decodeFormat: "float32",
      scaledValue: 10,
      unit: "kW",
      displayValue: "10 kW",
    });
  });

  test("builds CSV with escaped cells and logger entries cleanly", () => {
    const rows = extractReadCardRows(
      [
        {
          ...baseCards[0],
          name: 'Meter, "Main"',
          quantity: 1,
        },
      ],
      {
        "card-1": {
          success: true,
          data: [2305],
          error: null,
          lastUpdated: "2026-12-22T05:00:00.000Z",
        },
      },
    );

    const csv = buildReadSnapshotCsv(rows);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("ScaledValue,Unit,DisplayValue");
    expect(lines[1]).toContain('"Meter, ""Main"""');
    expect(lines[1]).toContain(",2305,2305,230.5,V,230.5 V");

    const entries = toLoggerEntries(rows);
    expect(entries).toEqual([
      {
        timestamp: "2026-12-22T05:00:00.000Z",
        slaveId: 1,
        address: 0,
        value: 2305,
        fc: 3,
        cardName: 'Meter, "Main"',
        registerAlias: "",
        decodeFormat: "int16",
        decodedValue: "2305",
        scaledValue: 230.5,
        unit: "V",
        displayValue: "230.5 V",
      },
    ]);
  });

  test("skips failed or empty cards cleanly", () => {
    const rows = extractReadCardRows(baseCards, {
      "card-1": { success: false, data: null, error: "Timeout", lastUpdated: null },
    });
    expect(rows).toEqual([]);
  });
});
