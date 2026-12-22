import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildXlsxWorkbook } from "./xlsx-writer";

describe("xlsx-writer", () => {
  test("creates a valid multi-sheet OOXML zip archive verified by Python zipfile", () => {
    const bytes = buildXlsxWorkbook([
      {
        name: "Summary / KPI",
        headers: ["Field", "Value"],
        rows: [
          ["Project", "Substation #1"],
          ["Availability %", 99.5],
          ["Passed", true],
        ],
      },
      {
        name: "P2P Register Checkout",
        headers: ["SlaveID", "Address", "Alias", "Measured", "Unit"],
        rows: [
          [1, 40001, "Voltage L1", 230.5, "V"],
          [2, 40002, "Freq", 50.01, "Hz"],
        ],
      },
    ]);

    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "modscan-xlsx-"));
    try {
      const xlsxPath = path.join(tmpDir, "test-report.xlsx");
      fs.writeFileSync(xlsxPath, bytes);

      const out = execFileSync(
        "python3",
        [
          "-c",
          `import zipfile, xml.etree.ElementTree as ET
with zipfile.ZipFile(${JSON.stringify(xlsxPath)}) as z:
  assert z.testzip() is None
  names = z.namelist()
  assert '[Content_Types].xml' in names
  ct = z.read('[Content_Types].xml').decode('utf-8')
  assert 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml' in ct
  assert 'spreadsheetml.workbook+xml' not in ct
  st = z.read('xl/styles.xml').decode('utf-8')
  assert '<cellStyles' in st
  assert 'xl/worksheets/sheet1.xml' in names
  assert 'xl/worksheets/sheet2.xml' in names
  s2 = z.read('xl/worksheets/sheet2.xml').decode('utf-8')
  assert '230.5' in s2 and 'Voltage L1' in s2
  wb = ET.fromstring(z.read('xl/workbook.xml'))
  sheets = [el.attrib['name'] for el in wb.iter() if el.tag.endswith('sheet')]
  print('|'.join(sheets))`,
        ],
        { encoding: "utf8" },
      ).trim();

      expect(out).toBe("Summary   KPI|P2P Register Checkout");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
