const MCP_PROTOCOL_VERSION = "2024-11-05";

const BUILTIN_PROFILES_SUMMARY = [
  { id: "eastron-sdm630", manufacturer: "Eastron", model: "SDM630", category: "Power & Energy Meter" },
  { id: "eastron-sdm120", manufacturer: "Eastron", model: "SDM120-M", category: "1-Phase Energy Meter" },
  { id: "eastron-sdm230", manufacturer: "Eastron", model: "SDM230", category: "1-Phase Energy Meter" },
  { id: "schneider-pm5000", manufacturer: "Schneider Electric", model: "PM5000 Series", category: "Power Meter" },
  { id: "schneider-pm2200", manufacturer: "Schneider Electric", model: "EasyLogic PM2100 / PM2200", category: "Power Meter" },
  { id: "abb-m4m", manufacturer: "ABB", model: "M4M Series", category: "Power Analyzer" },
  { id: "chint-dtsu666", manufacturer: "CHINT", model: "DTSU666", category: "3-Phase Energy Meter" },
  { id: "chint-ddsu666", manufacturer: "CHINT", model: "DDSU666", category: "1-Phase Energy Meter" },
  { id: "acrel-apm", manufacturer: "Acrel", model: "APM Series", category: "Power Meter" },
  { id: "acrel-adw300", manufacturer: "Acrel", model: "ADW300", category: "IoT Power Meter" },
  { id: "siemens-pac3220", manufacturer: "Siemens", model: "SENTRON PAC3120 / PAC3220", category: "Power Analyzer" },
  { id: "carlo-gavazzi-em24", manufacturer: "Carlo Gavazzi", model: "EM24-IS / EM21", category: "Energy Analyzer" },
  { id: "socomec-diris-a40", manufacturer: "Socomec", model: "DIRIS A-40", category: "Power Analyzer" },
  { id: "huawei-sun2000", manufacturer: "Huawei", model: "SUN2000 Series", category: "Solar Inverter" },
  { id: "sungrow-sg", manufacturer: "Sungrow", model: "SG Series", category: "Solar Inverter" },
  { id: "growatt-min-mod", manufacturer: "Growatt", model: "MIN / MIC / MOD Series", category: "Solar Inverter" },
  { id: "solis-grid", manufacturer: "Solis", model: "Grid-Tied / S5 / S6", category: "Solar Inverter" },
  { id: "deye-sunsynk", manufacturer: "Deye / Sunsynk", model: "Hybrid Inverter", category: "Hybrid Solar Inverter" },
  { id: "abb-acs580", manufacturer: "ABB", model: "ACS580 / ACH580", category: "VFD / Drive" },
  { id: "delta-ms300", manufacturer: "Delta", model: "MS300 / MH300", category: "VFD / Drive" },
  { id: "xy-md02", manufacturer: "OEM / SHT20", model: "XY-MD02", category: "RS-485 Temp & Humidity" },
  { id: "jxct-soil-npk", manufacturer: "JXCT", model: "JXBS-3001 Soil 7-in-1", category: "Agricultural Soil Sensor" },
  { id: "generic-soil-4in1", manufacturer: "OEM", model: "4-in-1 Soil Sensor", category: "Agricultural Soil Sensor" },
  { id: "waveshare-rtu-relay", manufacturer: "Waveshare", model: "Modbus RTU Relay 8-Ch", category: "Relay Controller" },
];

const TOOL_SCHEMAS = {
  navigate: {
    type: "object",
    properties: {
      path: {
        type: "string",
        enum: ["/scan", "/read", "/write", "/change-address", "/topology", "/projects", "/remote", "/diagnostics"],
      },
    },
    required: ["path"],
  },
  "ui.setTheme": {
    type: "object",
    properties: { theme: { type: "string", enum: ["light", "dark"] } },
    required: ["theme"],
  },
  "ui.setLanguage": {
    type: "object",
    properties: { language: { type: "string", enum: ["en", "th"] } },
    required: ["language"],
  },
  "demo.set": {
    type: "object",
    properties: { enabled: { type: "boolean" } },
    required: ["enabled"],
  },
  "connection.set": {
    type: "object",
    properties: {
      type: { type: "string", enum: ["serial", "tcp"] },
      port: { type: "string" },
      baudRate: { type: "number" },
      parity: { type: "string", enum: ["none", "even", "odd"] },
      stopBits: { type: "number", enum: [1, 2] },
      dataBits: { type: "number", enum: [7, 8] },
      tcpIp: { type: "string" },
      tcpPort: { type: "number" },
    },
    required: ["type"],
  },
  "slave.select": {
    type: "object",
    properties: { slaveId: { type: "integer", minimum: 1, maximum: 247 } },
    required: ["slaveId"],
  },
  "scan.start": {
    type: "object",
    properties: {
      startAddress: { type: "integer", minimum: 1, maximum: 247 },
      endAddress: { type: "integer", minimum: 1, maximum: 247 },
      timeout: { type: "number" },
    },
  },
  "scan.cancel": { type: "object", properties: {} },
  "read.addCard": {
    type: "object",
    properties: {
      name: { type: "string" },
      slaveAddress: { type: "integer", minimum: 1, maximum: 247 },
      functionCode: { type: "integer", enum: [1, 2, 3, 4] },
      registerAddress: { type: "integer", minimum: 0 },
      quantity: { type: "integer", minimum: 1, maximum: 125 },
      decodeFormat: {
        type: "string",
        enum: ["raw", "hex", "binary", "int16", "uint16", "int32", "uint32", "float32", "float64", "bitfield", "ascii"],
      },
      byteOrder: { type: "string", enum: ["ABCD", "CDAB", "BADC", "DCBA"] },
      scaleFactor: { type: "number" },
      scaleOffset: { type: "number" },
      unit: { type: "string" },
    },
    required: ["slaveAddress", "functionCode", "registerAddress", "quantity"],
  },
  "read.updateCard": {
    type: "object",
    properties: {
      cardId: { type: "string" },
      updates: { type: "object" },
    },
    required: ["cardId", "updates"],
  },
  "read.removeCard": {
    type: "object",
    properties: { cardId: { type: "string" } },
    required: ["cardId"],
  },
  "read.clearCards": {
    type: "object",
    properties: { slaveAddress: { type: "integer", minimum: 1, maximum: 247 } },
  },
  "read.setAddressMode": {
    type: "object",
    properties: { mode: { type: "string", enum: ["0-based", "1-based"] } },
    required: ["mode"],
  },
  "read.setInterval": {
    type: "object",
    properties: { interval: { type: "number" }, timeout: { type: "number" } },
  },
  "read.start": { type: "object", properties: {} },
  "read.stop": { type: "object", properties: {} },
  "read.exportCsv": {
    type: "object",
    properties: { savePath: { type: "string" } },
  },
  "write.execute": {
    type: "object",
    properties: {
      slaveAddress: { type: "integer", minimum: 1, maximum: 247 },
      functionCode: { type: "integer", enum: [5, 6, 15, 16] },
      address: { type: "integer", minimum: 0 },
      value: { type: "number" },
      coilValue: { type: "boolean" },
      values: { type: "array", items: { type: "number" } },
      coilValues: { type: "array", items: { type: "boolean" } },
      timeout: { type: "number" },
    },
    required: ["slaveAddress", "functionCode", "address"],
  },
  "profile.apply": {
    type: "object",
    properties: {
      profileId: { type: "string" },
      slaveId: { type: "integer", minimum: 1, maximum: 247 },
    },
    required: ["profileId", "slaveId"],
  },
  "alias.setDevice": {
    type: "object",
    properties: {
      slaveId: { type: "integer", minimum: 1, maximum: 247 },
      alias: { type: "string" },
      remark: { type: "string" },
    },
    required: ["slaveId", "alias"],
  },
  "alias.setRegisters": {
    type: "object",
    properties: {
      aliases: { type: "object", additionalProperties: { type: "string" } },
    },
    required: ["aliases"],
  },
  "project.setMeta": {
    type: "object",
    properties: {
      projectName: { type: "string" },
      companyName: { type: "string" },
      documentNumber: { type: "string" },
      customerName: { type: "string" },
      engineerName: { type: "string" },
    },
  },
  "project.exportXlsx": {
    type: "object",
    properties: { savePath: { type: "string" } },
  },
  "project.exportReport": {
    type: "object",
    properties: {
      format: { type: "string", enum: ["html", "csv"] },
      savePath: { type: "string" },
    },
  },
  "snapshot.capture": {
    type: "object",
    properties: { label: { type: "string" } },
  },
};

function toMcpToolName(action) {
  return (
    "modscan_" +
    String(action)
      .replace(/\./g, "_")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .toLowerCase()
  );
}

function buildMcpTools(actionCatalog) {
  const staticTools = [
    {
      name: "modscan_get_health",
      description: "Check ModScan Pro status, app version, active window count, and API key requirement.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
    },
    {
      name: "modscan_get_state",
      description: "Read current ModScan workspace state including connection, scannedDevices, Read & Poll cards, latestReadRows, and aliases.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
    },
    {
      name: "modscan_list_profiles",
      description: "List all 24 built-in Thailand and global Modbus device profile IDs supported by modscan_profile_apply.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
    },
  ];

  const actionTools = actionCatalog.map((item) => {
    const isWrite = item.action === "write.execute";
    const description = isWrite
      ? `${item.description}. SAFETY: Modbus writes alter physical device state — confirm target slaveAddress, functionCode, address, and value with the user first.`
      : item.description;

    return {
      name: toMcpToolName(item.action),
      description,
      inputSchema: TOOL_SCHEMAS[item.action] || { type: "object", properties: {} },
      ...(isWrite ? { annotations: { destructiveHint: true } } : {}),
    };
  });

  return [...staticTools, ...actionTools];
}

function jsonRpcError(id, code, message, data) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

function jsonRpcResult(id, result) {
  return {
    jsonrpc: "2.0",
    id,
    result,
  };
}

function createMcpHandler({ actionCatalog, getHealth, getState, dispatchCommand }) {
  const tools = buildMcpTools(actionCatalog);
  const actionByToolName = new Map(
    actionCatalog.map((item) => [toMcpToolName(item.action), item.action]),
  );

  const resources = [
    {
      uri: "modscan://state",
      name: "ModScan Workspace State",
      description: "Live connection, scanned devices, polling cards, latest decoded readings, and aliases.",
      mimeType: "application/json",
    },
    {
      uri: "modscan://profiles",
      name: "ModScan Device Profiles",
      description: "Built-in Modbus device profile catalog (meters, inverters, VFDs, sensors, relays).",
      mimeType: "application/json",
    },
  ];

  async function handleSingleRequest(req) {
    if (!req || typeof req !== "object" || req.jsonrpc !== "2.0" || typeof req.method !== "string") {
      return jsonRpcError(req?.id ?? null, -32600, "Invalid JSON-RPC 2.0 Request");
    }

    const { id, method, params } = req;
    const isNotification = id === undefined || id === null;

    if (method === "notifications/initialized" || method.startsWith("notifications/")) {
      return null;
    }

    if (method === "initialize") {
      let version = "1.4.3";
      try {
        const health = await Promise.resolve(getHealth());
        if (health?.version) version = health.version;
      } catch {
        /* Allow initialize to succeed offline before desktop app launches */
      }
      return jsonRpcResult(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: {
          name: "modscan-pro-mcp",
          version,
        },
      });
    }

    if (method === "ping") {
      return jsonRpcResult(id, {});
    }

    if (method === "tools/list") {
      return jsonRpcResult(id, { tools });
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const args = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};

      if (!toolName || typeof toolName !== "string") {
        return jsonRpcError(id, -32602, "Missing tool name");
      }

      try {
        let output;
        if (toolName === "modscan_get_health") {
          output = await Promise.resolve(getHealth());
        } else if (toolName === "modscan_get_state") {
          output = await Promise.resolve(getState());
        } else if (toolName === "modscan_list_profiles") {
          output = { count: BUILTIN_PROFILES_SUMMARY.length, profiles: BUILTIN_PROFILES_SUMMARY };
        } else {
          const action = actionByToolName.get(toolName);
          if (!action) {
            return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
          }
          output = await dispatchCommand(action, args, {
            windowId: args.windowId,
            timeoutMs: args.timeoutMs,
          });
        }

        return jsonRpcResult(id, {
          content: [{ type: "text", text: JSON.stringify(output ?? {}, null, 2) }],
          isError: false,
        });
      } catch (err) {
        return jsonRpcResult(id, {
          content: [
            {
              type: "text",
              text: JSON.stringify({ ok: false, error: err?.message || "Tool execution failed" }, null, 2),
            },
          ],
          isError: true,
        });
      }
    }

    if (method === "resources/list") {
      return jsonRpcResult(id, { resources });
    }

    if (method === "resources/read") {
      const uri = params?.uri;
      if (uri === "modscan://state") {
        const state = await Promise.resolve(getState());
        return jsonRpcResult(id, {
          contents: [{ uri, mimeType: "application/json", text: JSON.stringify(state ?? {}, null, 2) }],
        });
      }
      if (uri === "modscan://profiles") {
        return jsonRpcResult(id, {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify({ count: BUILTIN_PROFILES_SUMMARY.length, profiles: BUILTIN_PROFILES_SUMMARY }, null, 2),
            },
          ],
        });
      }
      return jsonRpcError(id, -32602, `Unknown resource URI: ${uri}`);
    }

    if (isNotification) return null;
    return jsonRpcError(id, -32601, `Method not found: ${method}`);
  }

  async function handleMessage(payload) {
    if (Array.isArray(payload)) {
      if (payload.length === 0) {
        return jsonRpcError(null, -32600, "Empty batch request");
      }
      const results = await Promise.all(payload.map((item) => handleSingleRequest(item)));
      const nonNull = results.filter((r) => r !== null);
      return nonNull.length > 0 ? nonNull : null;
    }
    return handleSingleRequest(payload);
  }

  return {
    tools,
    resources,
    handleMessage,
  };
}

module.exports = {
  MCP_PROTOCOL_VERSION,
  BUILTIN_PROFILES_SUMMARY,
  toMcpToolName,
  buildMcpTools,
  createMcpHandler,
};
