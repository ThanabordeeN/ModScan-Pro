import {
  DEVICE_PROFILES,
  getDeviceProfileById,
  buildWorkspaceFromProfile,
  mergeProfileIntoWorkspace,
  removeProfileFromWorkspace,
  parseMbmapJson,
} from "./device-profiles";

describe("device-profiles", () => {
  test("contains at least 20 verified popular Thailand and international presets", () => {
    expect(DEVICE_PROFILES.length).toBeGreaterThanOrEqual(20);
    const ids = DEVICE_PROFILES.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "eastron-sdm630",
        "eastron-sdm120",
        "schneider-pm5000",
        "schneider-pm2200",
        "abb-m4m",
        "chint-dtsu666",
        "chint-ddsu666",
        "acrel-apm",
        "acrel-adw300",
        "huawei-sun2000",
        "sungrow-sg",
        "xy-md02",
        "jxct-soil-npk",
        "generic-soil-4in1",
      ]),
    );

    // Every profile has unique ID and valid registers
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of DEVICE_PROFILES) {
      expect(p.registers.length).toBeGreaterThanOrEqual(2);
      for (const r of p.registers) {
        expect([1, 2, 3, 4]).toContain(r.functionCode);
        expect(r.address).toBeGreaterThanOrEqual(0);
        expect(r.quantity).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test("buildWorkspaceFromProfile produces readRanges, calibrated dashboardCards, and registerAliases", () => {
    const sdm630 = getDeviceProfileById("eastron-sdm630");
    expect(sdm630).toBeDefined();

    const workspace = buildWorkspaceFromProfile(sdm630!, 5);
    expect(workspace.deviceAlias.slaveId).toBe(5);
    expect(workspace.deviceAlias.alias).toBe("Eastron SDM630");
    expect(workspace.readRanges.length).toBeGreaterThanOrEqual(1);
    expect(workspace.readRanges.every((r) => r.slaveAddress === 5 && r.functionCode === 4)).toBe(true);
    expect(workspace.dashboardCards.length).toBeGreaterThanOrEqual(3);
    expect(workspace.dashboardCards[0].decodeFormat).toBe("float32");
    expect(workspace.dashboardCards[0].byteOrder).toBe("ABCD");
    expect(workspace.dashboardCards.some((c) => c.unit === "V")).toBe(true);
    expect(Object.keys(workspace.registerAliases).length).toBeGreaterThanOrEqual(6);
  });

  test("buildWorkspaceFromProfile isolates differing scales/units onto separate calibrated cards", () => {
    const xymd02 = getDeviceProfileById("xy-md02")!;
    const workspace = buildWorkspaceFromProfile(xymd02, 2);
    expect(workspace.dashboardCards).toHaveLength(2);
    expect(workspace.dashboardCards[0]).toMatchObject({
      slaveAddress: 2,
      functionCode: 4,
      registerAddress: 1,
      decodeFormat: "int16",
      scaleFactor: 0.1,
      unit: "°C",
    });
    expect(workspace.dashboardCards[1]).toMatchObject({
      slaveAddress: 2,
      functionCode: 4,
      registerAddress: 2,
      decodeFormat: "uint16",
      scaleFactor: 0.1,
      unit: "%RH",
    });
  });

  test("mergeProfileIntoWorkspace replaces old profile cards for the same slave without touching manual cards or other slaves", () => {
    const sdm120 = getDeviceProfileById("eastron-sdm120")!;
    const xymd02 = getDeviceProfileById("xy-md02")!;

    const first = mergeProfileIntoWorkspace(sdm120, 1, {
      readRanges: [],
      dashboardCards: [
        {
          cardId: "manual-1",
          name: "Manual Card",
          slaveAddress: 1,
          functionCode: 3,
          registerAddress: 99,
          quantity: 1,
        },
        {
          cardId: "profile-other-s2-fc3-0",
          name: "Slave 2 Profile Card",
          slaveAddress: 2,
          functionCode: 3,
          registerAddress: 0,
          quantity: 1,
        },
      ],
      registerAliases: {},
    });
    expect(first.dashboardCards.some((c) => c.cardId === "manual-1")).toBe(true);
    expect(first.dashboardCards.some((c) => c.cardId === "profile-other-s2-fc3-0")).toBe(true);

    // Re-assign slave 1 from SDM120 -> XY-MD02
    const second = mergeProfileIntoWorkspace(xymd02, 1, {
      readRanges: first.readRanges,
      dashboardCards: first.dashboardCards,
      registerAliases: first.registerAliases,
    });
    expect(second.dashboardCards.some((c) => c.cardId.includes("eastron-sdm120"))).toBe(false);
    expect(second.dashboardCards.some((c) => c.cardId.includes("xy-md02-s1"))).toBe(true);
    expect(second.dashboardCards.some((c) => c.cardId === "manual-1")).toBe(true);
    expect(second.dashboardCards.some((c) => c.cardId === "profile-other-s2-fc3-0")).toBe(true);

    // Clearing profile for slave 1 keeps manual-1 and slave 2 intact
    const cleared = removeProfileFromWorkspace(1, {
      readRanges: second.readRanges,
      dashboardCards: second.dashboardCards,
    });
    expect(cleared.dashboardCards.some((c) => c.cardId.includes("xy-md02-s1"))).toBe(false);
    expect(cleared.dashboardCards.some((c) => c.cardId === "manual-1")).toBe(true);
    expect(cleared.dashboardCards.some((c) => c.cardId === "profile-other-s2-fc3-0")).toBe(true);
  });

  test("parseMbmapJson parses nobrega8/mbmap-library schema accurately", () => {
    const sample = JSON.stringify({
      mbmap: 2,
      vendor: "TestVendor",
      model: "Meter-X1",
      byte_order: "big",
      word_order: "little",
      address_base: 0,
      source: "Test Manual v1.0",
      sources: [{ url: "https://example.com/manual.pdf" }],
      registers: [
        { area: "input", address: "0x0000", type: "int32", scale: 0.1, unit: "V", name: "Voltage L1-N" },
        { area: "holding", address: 10, type: "uint16", scale: 0.01, unit: "Hz", access: "RW", name: "Frequency" },
        { area: "coil", address: 0, type: "bool", access: "RW", name: "Relay 1" },
      ],
    });

    const profile = parseMbmapJson(sample);
    expect(profile.manufacturer).toBe("TestVendor");
    expect(profile.model).toBe("Meter-X1");
    expect(profile.sourceUrl).toBe("https://example.com/manual.pdf");
    expect(profile.registers).toHaveLength(3);
    expect(profile.registers[0]).toMatchObject({
      functionCode: 4,
      address: 0,
      quantity: 2,
      dataType: "int32",
      byteOrder: "CDAB",
      scale: 0.1,
      unit: "V",
    });
    expect(profile.registers[1].writable).toBe(true);
    expect(profile.registers[2].functionCode).toBe(1);
  });
});
