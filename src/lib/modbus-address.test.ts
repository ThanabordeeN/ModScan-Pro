import {
  formatModbusAddress,
  parseAddressForMode,
  getModiconPrefixBase,
} from "./modbus-address";

describe("modbus-address", () => {
  test("maps function codes to Modicon bases", () => {
    expect(getModiconPrefixBase(1)).toBe(0);
    expect(getModiconPrefixBase(2)).toBe(10000);
    expect(getModiconPrefixBase(4)).toBe(30000);
    expect(getModiconPrefixBase(3)).toBe(40000);
    expect(getModiconPrefixBase(16)).toBe(40000);
  });

  test("formats 0-based and 1-based addresses across register types", () => {
    expect(formatModbusAddress(0, 3, "0-based")).toBe("0");
    expect(formatModbusAddress(0, 3, "1-based")).toBe("40001");
    expect(formatModbusAddress(9, 4, "1-based")).toBe("30010");
    expect(formatModbusAddress(4, 2, "1-based")).toBe("10005");
    expect(formatModbusAddress(0, 1, "1-based")).toBe("00001");
    expect(formatModbusAddress(10000, 3, "1-based")).toBe("410001");
  });

  test("parses user-entered 1-based addresses back to 0-based protocol offsets", () => {
    expect(parseAddressForMode(40001, 3, "1-based")).toBe(0);
    expect(parseAddressForMode(40100, 6, "1-based")).toBe(99);
    expect(parseAddressForMode(30005, 4, "1-based")).toBe(4);
    expect(parseAddressForMode(10001, 2, "1-based")).toBe(0);
    expect(parseAddressForMode(1, 5, "1-based")).toBe(0);
    expect(parseAddressForMode(410001, 3, "1-based")).toBe(10000);
    expect(parseAddressForMode(0, 3, "0-based")).toBe(0);
  });
});
