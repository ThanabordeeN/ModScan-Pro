import {
  exportRegisterMapCsv,
  importRegisterMapCsv,
  exportRegisterMapJson,
  importRegisterMapJson,
  parseRegisterKey,
} from "./register-map";

describe("register-map import/export", () => {
  test("exports and re-imports CSV round-trip accurately", () => {
    const registerAliases = {
      "1-3-0-0": "Phase A Voltage",
      "1-3-0-2": "Phase B, Voltage",
      "2-4-100-1": 'Active "Power"',
    };
    const csv = exportRegisterMapCsv(registerAliases, [
      { slaveId: 1, alias: "Main Meter" },
    ]);

    expect(csv).toContain("slaveId,functionCode,startAddress,registerIndex,address,alias,deviceName");
    expect(csv).toContain("1,3,0,0,0,Phase A Voltage,Main Meter");
    expect(csv).toContain('"Phase B, Voltage"');

    const imported = importRegisterMapCsv(csv);
    expect(imported.importedCount).toBe(3);
    expect(imported.skippedCount).toBe(0);
    expect(imported.aliases).toEqual(registerAliases);
  });

  test("imports simplified 4-column CSV (slaveId,fc,address,alias)", () => {
    const csv = [
      "slaveId,fc,address,alias",
      "1,3,400,Frequency Hz",
      "2,4,10,Water Temp",
      "999,3,0,Invalid Slave",
    ].join("\n");

    const result = importRegisterMapCsv(csv);
    expect(result.importedCount).toBe(2);
    expect(result.skippedCount).toBe(1);
    expect(result.aliases).toEqual({
      "1-3-400-0": "Frequency Hz",
      "2-4-10-0": "Water Temp",
    });
  });

  test("exports and imports JSON register map", () => {
    const aliases = { "1-3-0-0": "Voltage L1" };
    const json = exportRegisterMapJson(aliases, [{ slaveId: 1, alias: "SDM630" }]);
    const imported = importRegisterMapJson(json);

    expect(imported.importedCount).toBe(1);
    expect(imported.skippedCount).toBe(0);
    expect(imported.aliases).toEqual(aliases);
  });

  test("rejects malformed keys", () => {
    expect(parseRegisterKey("invalid")).toBeNull();
    expect(parseRegisterKey("0-3-0-0")).toBeNull();
    expect(parseRegisterKey("1-9-0-0")).toBeNull();
    expect(parseRegisterKey("1-3-10-2")).toEqual({
      slaveId: 1,
      functionCode: 3,
      startAddress: 10,
      registerIndex: 2,
      address: 12,
    });
  });
});
