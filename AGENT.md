# AGENT.md — AI Agent Setup & Automation API Guide for ModScan Pro (`v1.4.2`)

> Use this guide when an AI agent (Claude Code, Codex, Antigravity, Cursor, OpenCode, or an automated script) needs to install, launch, and operate **ModScan Pro Community** over its local HTTP + SSE Automation API.

- **Web Docs:** [https://modscan.nounxlab.com/docs](https://modscan.nounxlab.com/docs)
- **Raw Agent Guide URL:** [https://modscan.nounxlab.com/agent.md](https://modscan.nounxlab.com/agent.md)
- **Source Repository:** [https://github.com/ThanabordeeN/ModScan-Pro](https://github.com/ThanabordeeN/ModScan-Pro)
- **Repo Developer Instructions:** See [`AGENTS.md`](./AGENTS.md) if you are modifying ModScan source code itself.

---

## 1. Quick Decision: How Is ModScan Running?

Check if ModScan's local Automation API is already running on port **`3456`** (default):

```bash
curl -s http://127.0.0.1:3456/api/automation/health
```

Expected response when ready:

```json
{"ok":true,"version":"1.4.2","clients":0,"windowCount":1,"authRequired":false}
```

- If `windowCount >= 1`, skip setup and go straight to **Section 3 (Automation API)**.
- If the connection is refused (or `windowCount` is `0`), follow **Section 2 (Setup & Launch)**.

---

## 2. Setup & Launch Instructions

### Option A — Launch the Installed Desktop App (Recommended for End Users)
1. Download the installer for your OS from [https://modscan.nounxlab.com/download](https://modscan.nounxlab.com/download) or [GitHub Releases](https://github.com/ThanabordeeN/ModScan-Pro/releases/latest):
   - **Windows:** Installer (`Setup.exe`) or Portable (`.exe`)
   - **macOS (Apple Silicon):** `.dmg`
   - **Linux:** `.AppImage`
2. Open **ModScan Pro**. Leaving one desktop window open automatically starts the Automation API on `http://127.0.0.1:3456`.

### Option B — Clone and Run from Source (Linux / macOS / Windows)
**Prerequisites:** Node.js `>= 18` (`v22` recommended), `npm >= 9`, `git`.  
*(Do NOT run `npm run dev` alone for automation — `npm run dev` only serves Next.js UI on port `3000` without Electron's port `3456` Automation Server and hardware IPC.)*

```bash
git clone https://github.com/ThanabordeeN/ModScan-Pro.git
cd ModScan-Pro
npm install

# Launch full Electron desktop app + HTTP Automation Server (port 3456)
npm run electron:dev
```

If running on a headless Linux machine without an active desktop session, wrap with `xvfb-run`:

```bash
xvfb-run -a npm run electron:dev
```

Poll `/api/automation/health` until `"ok": true` and `"windowCount": 1` before sending commands.

### Environment Variables & Security
| Variable | Default | Purpose |
|---|---|---|
| `MODSCAN_PORT` | `3456` | Override Electron HTTP & Automation API port |
| `MODSCAN_API_TOKEN` | unset (`null`) | Optional Bearer token required on all API calls except `/api/automation/health` |

- **Loopback Guard:** When `MODSCAN_API_TOKEN` is **not** set, all non-loopback or tunneled (`Cloudflare Tunnel`) requests to `/api/automation/*` and `/api/v1/*` are blocked with `403`.
- **Authenticated Mode:** If `MODSCAN_API_TOKEN` is configured, pass `Authorization: Bearer <token>` on every request.

---

## 3. Core Inspection & Streaming Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/automation/health` | Check server liveness, app version, active `windowCount`, and `authRequired` |
| `GET` | `/api/automation/actions` | Return the live `ACTION_CATALOG` (25 actions, REST paths, payload schemas) |
| `GET` | `/api/automation/state` | Snapshot of active `route`, `connection`, `scannedDevices`, `cards`, `polling`, `latestReadRows`, `deviceAliases`, `registerAliases`, `theme`, `language` |
| `GET` | `/api/automation/events` | Server-Sent Events (SSE) stream emitting `state`, `command.result`, and `: ping` every 15s |
| `POST` | `/api/automation/command` | Unified command endpoint: `{ "action": "<name>", "payload": { ... }, "windowId"?: "...", "timeoutMs"?: 15000 }` |
| `POST` | `/api/v1/...` | Direct REST alias per action (see table below; accepts flat payload JSON or `{ "payload": ... }`) |

Commands run inside the active Electron window and **update the desktop UI in real time**.

---

## 4. Automation Command Reference (`ACTION_CATALOG`)

### Navigation & Workspace UI
| Action | REST Alias | Payload Schema |
|---|---|---|
| `navigate` | `POST /api/v1/navigate` | `{ "path": "/scan \| /read \| /write \| /change-address \| /topology \| /projects \| /remote \| /diagnostics" }` |
| `ui.setTheme` | `POST /api/v1/ui/theme` | `{ "theme": "light \| dark" }` |
| `ui.setLanguage` | `POST /api/v1/ui/language` | `{ "language": "en \| th" }` |
| `demo.set` | `POST /api/v1/demo` | `{ "enabled": true \| false }` |

### Connection & Device Discovery
| Action | REST Alias | Payload Schema |
|---|---|---|
| `connection.set` | `POST /api/v1/connection` | `{ "type": "serial \| tcp", "port"?: string, "baudRate"?: number, "parity"?: "none \| even \| odd", "stopBits"?: 1 \| 2, "dataBits"?: 7 \| 8, "tcpIp"?: string, "tcpPort"?: number }` |
| `slave.select` | `POST /api/v1/slave/select` | `{ "slaveId": 1..247 }` |
| `scan.start` | `POST /api/v1/scan/start` | `{ "startAddress"?: number, "endAddress"?: number, "timeout"?: number }` |
| `scan.cancel` | `POST /api/v1/scan/cancel` | `{}` |

### Profiles & Aliases
| Action | REST Alias | Payload Schema |
|---|---|---|
| `profile.apply` | `POST /api/v1/profile/apply` | `{ "profileId": string, "slaveId": number }` |
| `alias.setDevice` | `POST /api/v1/alias/device` | `{ "slaveId": number, "alias": string, "remark"?: string }` |
| `alias.setRegisters` | `POST /api/v1/alias/registers` | `{ "aliases": Record<string, string> }` |

#### Built-In `profileId` Values (`src/lib/device-profiles.ts`)
- **Power & Energy Meters:** `eastron-sdm630`, `eastron-sdm120`, `eastron-sdm230`, `schneider-pm5000`, `schneider-pm2200`, `abb-m4m`, `chint-dtsu666`, `chint-ddsu666`, `acrel-apm`, `acrel-adw300`, `siemens-pac3220`, `carlo-gavazzi-em24`, `socomec-diris-a40`
- **Solar Inverters:** `huawei-sun2000`, `sungrow-sg`, `growatt-min-mod`, `solis-grid`, `deye-sunsynk`
- **VFDs:** `abb-acs580`, `delta-ms300`
- **Sensors & Relays:** `xy-md02`, `jxct-soil-npk`, `generic-soil-4in1`, `waveshare-rtu-relay`

### Read & Poll Cards
Valid `decodeFormat` values: `raw`, `hex`, `binary`, `int16`, `uint16`, `int32`, `uint32`, `float32`, `float64`, `bitfield`, `ascii`.

| Action | REST Alias | Payload Schema |
|---|---|---|
| `read.addCard` | `POST /api/v1/read/add-card` | `{ "name"?: string, "slaveAddress": number, "functionCode": 1 \| 2 \| 3 \| 4, "registerAddress": number, "quantity": number, "decodeFormat"?: string, "byteOrder"?: "ABCD \| CDAB \| BADC \| DCBA", "scaleFactor"?: number, "scaleOffset"?: number, "unit"?: string }` |
| `read.updateCard` | `POST /api/v1/read/update-card` | `{ "cardId": string, "updates": object }` |
| `read.removeCard` | `POST /api/v1/read/remove-card` | `{ "cardId": string }` |
| `read.clearCards` | `POST /api/v1/read/clear-cards` | `{ "slaveAddress"?: number }` |
| `read.setAddressMode` | `POST /api/v1/read/address-mode` | `{ "mode": "0-based \| 1-based" }` |
| `read.setInterval` | `POST /api/v1/read/interval` | `{ "interval"?: number, "timeout"?: number }` |
| `read.start` | `POST /api/v1/read/start` | `{}` |
| `read.stop` | `POST /api/v1/read/stop` | `{}` |
| `read.exportCsv` | `POST /api/v1/read/export-csv` | `{ "savePath"?: string }` |

### Write Operations (**Use Explicit Human Confirmation**)
| Action | REST Alias | Payload Schema |
|---|---|---|
| `write.execute` | `POST /api/v1/write` | `{ "slaveAddress": number, "functionCode": 5 \| 6 \| 15 \| 16, "address": number, "value"?: number, "coilValue"?: boolean, "values"?: number[], "coilValues"?: boolean[], "timeout"?: number }` |

### Commissioning Reports & Diagnostic Snapshots
| Action | REST Alias | Payload Schema |
|---|---|---|
| `project.setMeta` | `POST /api/v1/project/meta` | `{ "projectName"?: string, "companyName"?: string, "documentNumber"?: string, "customerName"?: string, "engineerName"?: string }` |
| `project.exportXlsx` | `POST /api/v1/project/export-xlsx` | `{ "savePath"?: string }` *(returns base64 or saves 4-sheet OOXML `.xlsx` to disk)* |
| `project.exportReport` | `POST /api/v1/project/export-report` | `{ "format"?: "html \| csv", "savePath"?: string }` |
| `snapshot.capture` | `POST /api/v1/snapshot/capture` | `{ "label"?: string }` |

---

## 5. End-to-End Agent Workflow Example (Modbus TCP / Simulator)

```bash
BASE="http://127.0.0.1:3456"

# 1. Verify desktop app & Automation API are up
curl -s "$BASE/api/automation/health"

# 2. Configure Modbus TCP target (e.g. simulator on 127.0.0.1:5020)
curl -s -X POST "$BASE/api/v1/connection" \
  -H "Content-Type: application/json" \
  -d '{"type":"tcp","tcpIp":"127.0.0.1","tcpPort":5020}'

# 3. Scan Slave IDs 1..5
curl -s -X POST "$BASE/api/v1/scan/start" \
  -H "Content-Type: application/json" \
  -d '{"startAddress":1,"endAddress":5,"timeout":300}'

# 4. Apply built-in presets (syncs Read cards and aliases automatically)
curl -s -X POST "$BASE/api/v1/profile/apply" \
  -H "Content-Type: application/json" \
  -d '{"profileId":"eastron-sdm630","slaveId":1}'

# 5. Or add a custom scaled Float32 card manually
curl -s -X POST "$BASE/api/v1/read/add-card" \
  -H "Content-Type: application/json" \
  -d '{"name":"Bus Voltage","slaveAddress":1,"functionCode":4,"registerAddress":0,"quantity":2,"decodeFormat":"float32","byteOrder":"ABCD","scaleFactor":1,"unit":"V"}'

# 6. Navigate to Read & Poll and start live sequential polling
curl -s -X POST "$BASE/api/v1/navigate" -H "Content-Type: application/json" -d '{"path":"/read"}'
curl -s -X POST "$BASE/api/v1/read/start" -H "Content-Type: application/json" -d '{}'

# 7. Read live decoded register values from state
sleep 2
curl -s "$BASE/api/automation/state"

# 8. Export commissioning handover files to disk
curl -s -X POST "$BASE/api/v1/project/meta" \
  -H "Content-Type: application/json" \
  -d '{"projectName":"MDB-1 Handover","companyName":"NounX Lab","documentNumber":"COM-2026-001","customerName":"Factory A","engineerName":"Field Engineer"}'

curl -s -X POST "$BASE/api/v1/project/export-xlsx" \
  -H "Content-Type: application/json" \
  -d '{"savePath":"/tmp/mdb1-commissioning.xlsx"}'
```

---

## 6. Agent Guardrails

1. **Always check address indexing (`0-based` vs `1-based` / `40001`):** Confirm with `read.setAddressMode` or check `state.addressMode` before reading or writing registers.
2. **Require explicit human confirmation before `write.execute` (`FC05/06/15/16`):** Modbus writes mutate live relays, VFDs, and meter configuration registers. Never execute writes speculatively.
3. **Use Demo Mode (`demo.set`) or a local TCP simulator when testing without hardware:** Do not probe random public IP addresses.
4. **Never wipe manual cards unnecessarily:** Use `read.clearCards` with `{ "slaveAddress": <id> }` when resetting one device rather than clearing the whole workspace unless requested.
