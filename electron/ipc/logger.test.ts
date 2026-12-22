import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mockShowSaveDialog = jest.fn();

jest.mock("electron", () => ({
  dialog: {
    showSaveDialog: (...args: unknown[]) => mockShowSaveDialog(...args),
  },
}));

const { LoggerService } = require("./logger");

describe("LoggerService CSV streaming", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "modscan-logger-"));
    mockShowSaveDialog.mockReset();
  });

  afterEach(async () => {
    await LoggerService.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("writes enriched CSV header and rows through start/log/stop", async () => {
    const outFile = path.join(tmpDir, "read-log.csv");
    mockShowSaveDialog.mockResolvedValue({ canceled: false, filePath: outFile });

    const started = await LoggerService.start();
    expect(started).toEqual({ success: true, filePath: outFile });

    const logged = await LoggerService.log([
      {
        timestamp: "2026-12-22T05:00:00.000Z",
        slaveId: 1,
        fc: 3,
        address: 0,
        value: 2305,
        cardName: 'Meter, "A"',
        registerAlias: "Voltage L1",
        decodeFormat: "int16",
        decodedValue: "2305",
        scaledValue: 230.5,
        unit: "V",
        displayValue: "230.5 V",
      },
    ]);
    expect(logged).toEqual({ success: true });

    const stopped = await LoggerService.stop();
    expect(stopped).toEqual({ success: true, filePath: outFile });

    const content = fs.readFileSync(outFile, "utf8");
    const lines = content.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("CardName,SlaveID,FunctionCode,Address,RegisterAlias,DecodeFormat,RawValue,DecodedValue,ScaledValue,Unit,DisplayValue");
    expect(lines[1]).toContain('"Meter, ""A""",1,3,0,Voltage L1,int16,2305,2305,230.5,V,230.5 V');
  });

  test("handles cancelled save dialog gracefully", async () => {
    mockShowSaveDialog.mockResolvedValue({ canceled: true, filePath: undefined });
    const res = await LoggerService.start();
    expect(res).toEqual({ success: false, cancelled: true });
  });
});
