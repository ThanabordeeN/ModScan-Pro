import {
  DEVICE_PROFILES,
  getDeviceProfileById,
  buildWorkspaceFromProfile,
} from "./device-profiles";

describe("device-profiles", () => {
  test("includes all 5 reference industrial power meter profiles", () => {
    const ids = DEVICE_PROFILES.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "eastron-sdm630",
        "schneider-pm5000",
        "abb-m4m",
        "chint-dtsu666",
        "acrel-apm",
      ]),
    );
  });

  test("builds read ranges and register aliases for a target slave ID", () => {
    const sdm630 = getDeviceProfileById("eastron-sdm630");
    expect(sdm630).toBeDefined();

    const workspace = buildWorkspaceFromProfile(sdm630!, 5);
    expect(workspace.deviceAlias.slaveId).toBe(5);
    expect(workspace.deviceAlias.alias).toBe("Eastron SDM630");
    expect(workspace.readRanges.length).toBeGreaterThanOrEqual(1);
    expect(workspace.readRanges.every((r) => r.slaveAddress === 5 && r.functionCode === 4)).toBe(true);
    expect(Object.keys(workspace.registerAliases).length).toBe(sdm630!.registers.length);
    expect(Object.values(workspace.registerAliases)).toContain("Phase 1 Line-to-Neutral Volts [V]");
  });
});
