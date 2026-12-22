# Changelog

All notable changes to ModScan Pro Community are documented here.

---

## [v1.4.4] — 2026-12-22

### Brand & Reliability
- **NanoEdge Rebrand (`nanoedge.app`)** — Updated app branding, `electron-builder` `appId` (`com.nanoedge.modscan-pro`), commissioning report defaults, documentation, and support/security channels (`support@nanoedge.app`, `security@nanoedge.app`, `https://modscan.nanoedge.app`)
- **Automation Auth IPC Fallback** — Added safe `try/catch` fallbacks in `automationAPI.getAuthConfig`, `generateApiKey`, and `clearApiKey` when the preload/main process predates the auth IPC handler

---

## [v1.4.3] — 2026-12-22

### New Features
- **Built-in MCP Server (`HTTP /mcp` & `stdio`)** — Connect Claude Desktop, Cursor, Antigravity, VS Code, or any Model Context Protocol client directly to ModScan via Streamable HTTP (`http://127.0.0.1:3456/mcp`) or `electron/mcp-server.js` (`modscan-mcp`) exposing 28 tools (`modscan_get_health`, `modscan_get_state`, `modscan_list_profiles`, and all 25 Automation actions) plus `modscan://state` and `modscan://profiles` resources
- **In-App API Key Management (`/remote`)** — Generate, reveal, copy, rotate, or disable a persistent Automation & MCP API key (`ms_...`) right inside the Remote Access page with one-click copyable MCP client configs and `Authorization: Bearer` / `X-API-Key` support (while `MODSCAN_API_TOKEN` remains supported as an environment override)

---

## [v1.4.2] — 2026-12-22

### UX & Workflow Improvements
- **Redesigned Projects & Commissioning Hub** — Streamlined into 2 clear views (`Workspace & Devices` and `Commissioning Report`) with a unified 5-column Device Directory & Profiles grid (inline alias, panel remark, profile selection, and quick add aligned vertically), live workspace summary strip, and sticky Live P2P Checkout Preview card before exporting `.xlsx`, PDF/HTML, or CSV
- **Type-to-Search `ProfileSelect` Combobox** — Added searchable dropdown with `— No profile (manual / clear) —` and one-click clear (`×`) in both Unit Scan and Projects, plus `removeProfileFromWorkspace` so clearing a profile removes auto-generated cards without wiping manual settings
- **Field-Engineer Copy Overhaul (TH & EN)** — Replaced awkward machine-translated and over-academic UI labels across Scan, Read & Poll, Write & Change Slave ID, Network Topology, Diagnostics, and Home with practical terminology actually used by industrial technicians (`Slave ID`, `Baud Rate`, `Response Latency`, `Master / Gateway`)

### Fixes & Reliability
- **Safe Diagnostic Frame IPC & `read.clearCards`** — Guarded `diagnosticAPI.getFrames`/`clearFrames` against older preload/IPC handlers and added `read.clearCards` action to the HTTP Automation Bridge
- **Unmocked Modbus TCP Integration Tests** — Added real `modbus-serial` `ServerTCP` wire-level integration tests verifying Keep-Alive connection reuse, sequential register block coalescing, TX/RX hex frame capture, and Modbus `Exception 02` diagnostics

---

## [v1.4.1] — 2026-12-22

### Fixes & Commissioning Reliability
- **Excel (`.xlsx`) OOXML Content-Type & Styles Fix** — Fixed `/xl/workbook.xml` content type to `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml` and added OOXML `<cellStyles>` definition in `xl/styles.xml` so workbooks open cleanly in Excel, LibreOffice Calc, and `openpyxl`
- **P2P PASS / FAIL Expected Limits UI** — Added inline `Expected PASS / FAIL Limits` editor and `Auto-Suggest Limits` preset button in Project Management (`modscan_expected_rules`) wired into both UI and Automation API report exports
- **Missing Data vs Failed Verdict** — Registers with configured threshold rules and no sample data now report `NO DATA` instead of `FAIL`, plus Thai font fallback (`Noto Sans Thai`, `Sarabun`) in printable HTML reports

---

## [v1.4.0] — 2026-12-22

### New Features
- **Zero-Friction Scan-to-Profile Assignment** — Select a device profile directly inline on each discovered Slave ID row in Unit Scan (or batch-apply one preset to all online devices) and jump straight into Read & Poll
- **Auto-Calibrated Read Cards from Profiles** — `buildWorkspaceFromProfile` and `mergeProfileIntoWorkspace` now sync `decodeFormat`, `byteOrder`, `scaleFactor`, and `unit` directly into `/read` polling cards automatically
- **Expanded Preset Library (Thailand & Global Popular Models)** — Added verified presets across Meters (`Eastron SDM120/230`, `Schneider PM2100/PM2200`, `CHINT DDSU666`, `Acrel ADW300`, `Siemens PAC3120/3220`, `Carlo Gavazzi EM24-IS`, `Socomec DIRIS A-40`), Solar Inverters (`Huawei SUN2000`, `Sungrow SG`, `Growatt MIN/MIC/MOD`, `Solis`, `Deye/Sunsynk`), VFDs (`ABB ACS580/ACH580`, `Delta MS300`), and RS-485 Sensors (`XY-MD02`, `JXCT JXBS-3001 Soil 7-in-1`, `Generic 4-in-1 Soil`, `Waveshare RTU Relay`)
- **`.mbmap.json` Importer** — Import CC0-1.0 register maps from `nobrega8/mbmap-library` (900+ devices) in Project Management

### Fixes
- **OTA Auto-Updater Reliability** — Added `zip` target for macOS (`latest-mac.yml`), enabled `autoInstallOnAppQuit`, wired live `downloading` state and MB/s progress UI, and added clear manual check status plus macOS unsigned fallback link

---

## [v1.3.0] — 2026-12-22

### New Features
- **Multi-Sheet Excel (`.xlsx`) Point-to-Point Checkout** — Zero-dependency OOXML workbook export with 4 tabs (`Cover & Summary`, `Device Inventory`, `P2P Register Checkout`, `Errors & Write Audit`) populated with live scaled readings
- **Custom Company Branding & 1-Page Print Layout** — Upload a company logo, set company name and document number, and generate compact A4 HTML/PDF handover reports with scaled engineering values and expected range `PASS / FAIL` verdicts
- **1-Based (`40001`) Addressing Toggle** — Switch between `0-based` protocol offsets and standard Modicon `1-based` (`00001`/`10001`/`30001`/`40001`) display and input across Read & Poll and Write Data
- **4-Way Byte-Order Compare** — Side-by-side live decoded preview for `ABCD`, `CDAB`, `BADC`, and `DCBA` right inside `RegisterCard` for multi-register values (`Float32`, `Int32`, `UInt32`, `Float64`)

### Fixes
- **GitHub Release Publisher** — Fixed `release.yml` authentication to use `GITHUB_TOKEN` for automated Linux, Windows, and macOS release uploads

---

## [v1.2.0] — 2026-12-22

### New Features
- **Register Map Import / Export** — Import and export register aliases via CSV (`slaveId,fc,address,alias`) and JSON in Project Management
- **Automated Commissioning Report** — Generate printable HTML/PDF and CSV commissioning handover reports with device KPIs, availability %, average latency, register verification, and approval sign-off blocks
- **Device Profile Library** — Built-in Modbus register profiles for Eastron SDM630, Schneider PM5000, ABB M4M, CHINT DTSU666, and Acrel APM meters with one-click workspace setup
- **Diagnostic Session Snapshots & Comparison** — Capture baseline/PM diagnostic snapshots and compare online device count, latency regressions, and missing units
- **Custom Scaling & Engineering Units** — Configure `Scale`, `Offset`, and `Unit` per polling card in `RegisterCard` with live scaled trend plotting
- **Read & Poll CSV Snapshot & Continuous Log** — Export current card readings (raw, decoded, scaled values, units, and aliases) as CSV or stream continuous poll cycles to disk on `/read`
- **Restraint-First UI Refresh** — Refined typography, hairline borders, 3-tab Project Management layout, and compact sidebar controls while preserving brand palette

### Brand & Fixes
- **NanoEdge Rebrand** — Migrated branding, legal docs, and contact channels (`support@nanoedge.app`, `security@nanoedge.app`, `modscan.nanoedge.app`)
- **Home Route Fix** — Replaced broken `/dashboard` link on home page with `/topology` and `/diagnostics`

---

## [v1.1.0] — 2026-06-09

### New Features
- **Register Diagnostics** — Per-register diagnostic panel with per-device latency tracking for faster fault isolation

### Bug Fixes
- **Float64 DCBA** — Corrected byte-order handling for DCBA float64 register reads
- **Polling Exception Propagation** — Polling exceptions now surface to the user instead of silently failing
- **Sponsor Page** — Restored PromptPay QR code and fixed default language to English

---

## [v1.0.0] — 2026-05-05

### Initial Release

- **Device Scanner** — Discover Modbus RTU/TCP devices across address range 1–247
- **Read Dashboard** — Real-time polling of Holding Registers, Input Registers, Coils, and Discrete Inputs (FC01–FC04)
- **Write Operations** — Write single/multiple Coils and Registers (FC05, FC06, FC15, FC16) with confirmation
- **Address Change Wizard** — Change device Slave ID with automatic verify and retry
- **Network Topology** — Visual map of discovered devices (ReactFlow)
- **Remote Access** — Cloudflare Quick Tunnel for remote session sharing
- **CSV Data Logger** — Log real-time register values to CSV
- **Project Manager** — Save and restore workspace configurations
- **Diagnostic System** — Structured error log, write audit trail, and diagnostic bundle export
- **Multi-window** — Independent workspaces per window
- **Demo Mode** — Simulated devices for UI exploration without hardware
- **Thai/English UI**
