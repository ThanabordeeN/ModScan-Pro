# Changelog

All notable changes to ModScan Pro Community are documented here.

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
- **NounX Lab Rebrand** — Migrated branding, legal docs, and contact channels (`support@nounxlab.com`, `security@nounxlab.com`, `modscan.nounxlab.com`)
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
