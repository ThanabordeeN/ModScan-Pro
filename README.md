# ModScan Community

An open-source (AGPLv3) desktop **Industrial Commissioning & Diagnostics Workbench** for Modbus RTU and Modbus TCP — built for field engineers, system integrators, and developers, maintained by **NounX Lab**.

- **Website & Free Online Tools:** [https://modscan.nounxlab.com](https://modscan.nounxlab.com)
- **Supported Device Presets:** [https://modscan.nounxlab.com/devices](https://modscan.nounxlab.com/devices)
- **Latest Releases (Windows, macOS Apple Silicon, Linux):** [GitHub Releases](https://github.com/ThanabordeeN/ModScan-Pro/releases)
- **Organization:** [https://nounxlab.com](https://nounxlab.com)
- **Support / Security:** `support@nounxlab.com` · `security@nounxlab.com`

---

## Key Features (`v1.4.3`)

- **Device Scanner & Inline Profile Assignment (1–247)** — Discover RS-485 RTU & Modbus TCP nodes, track latency per unit in ms, assign device profiles inline per ID (or batch-apply across all online IDs), and export scan history to CSV.
- **24 Built-In Presets + Open `.mbmap.json` Importer** — Verified register maps for popular Thailand & international devices: Eastron (`SDM120/230/630`), Schneider (`PM2100/2200`, `PM5000`), CHINT (`DTSU666/DDSU666`), Acrel (`ADW300`, `APM`), ABB (`M4M`, `ACS580/ACH580`), Siemens (`SENTRON PAC3120/3220`), Carlo Gavazzi (`EM24-IS`), Socomec (`DIRIS A-40`), Huawei (`SUN2000`), Sungrow (`SG`), Growatt, Solis, Deye/Sunsynk, Delta (`MS300`), `XY-MD02`, `JXCT Soil 7-in-1 (NPK)`, OEM `4-in-1 Soil`, and Waveshare `8-Ch Relay` — plus importing CC0 `.mbmap.json` files from [`nobrega8/mbmap-library`](https://github.com/nobrega8/mbmap-library).
- **Read & Poll with `40001` Mode & 4-Way Byte Order Compare** — Poll FC01–FC04 cards, switch between `0-based` and `1-based` (`40001`/`30001`/`10001`/`00001`) addressing, compare `ABCD / CDAB / BADC / DCBA` live, apply linear scaling (`Scale × raw + Offset`) + units, plot trends, and stream continuous CSV logs to disk.
- **Commissioning Reports & Validated 4-Sheet Excel (`.xlsx`)** — Generate A4 printable HTML/PDF reports with company branding & expected `PASS / FAIL / NO DATA` limits alongside 4-sheet OOXML Excel workbooks (`Cover & Summary`, `Device Inventory`, `P2P Register Checkout`, `Errors & Write Audit`).
- **Logical Network Topology & Remote Access** — Visualize bus health on an interactive diagram and share password-protected remote diagnostic sessions via Cloudflare Quick Tunnel.
- **Safe Write & Address Wizard** — Execute FC05, FC06, FC15, FC16 writes and reassign Slave IDs with read-back verification.
- **Diagnostics, MCP Server & HTTP/SSE Automation API** — Compare baseline vs PM snapshots, export diagnostic bundles, generate an API key in `/remote`, and connect AI agents via native **MCP** (`http://127.0.0.1:3456/mcp` or `electron/mcp-server.js`) or REST/SSE (`127.0.0.1:3456`, see [AGENT.md](./AGENT.md)).

---

## Getting Started

### Prerequisites

- Node.js v18 or higher (v22 recommended)
- npm v9 or higher
- USB-to-RS485 converter (for RTU) or network access (for TCP)

### Installation & Development

```bash
git clone https://github.com/ThanabordeeN/ModScan-Pro.git
cd ModScan-Pro
npm install

# Web UI dev server (http://localhost:3000)
npm run dev

# Full Electron desktop app
npm run electron:dev

# Run test suite (21 suites / 268 tests)
npm test
```

### AI Agent Setup, MCP Server & API Control

Point your AI agent (Claude Desktop, Claude Code, Codex, Antigravity, Cursor, or automation script) to **[AGENT.md](./AGENT.md)** (also published at [`https://modscan.nounxlab.com/agent.md`](https://modscan.nounxlab.com/agent.md)) for installation steps, **MCP Server** configuration (`http://127.0.0.1:3456/mcp` + `stdio`), **API Key** setup in `/remote`, and all REST/SSE automation actions.

### Build Installers

```bash
npm run build
npm run electron:build
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, Tailwind CSS, Recharts, ReactFlow |
| Desktop Shell | Electron 40, `electron-updater` |
| Modbus Protocol | `modbus-serial` + `serialport` |
| Testing | Jest 30, `@testing-library/react`, Simulated Modbus TCP E2E |

---

## Safety, Security & License

- **Safety:** Modbus writes alter live industrial equipment state. See [SAFETY.md](./SAFETY.md).
- **Security:** See [SECURITY.md](./SECURITY.md) or email `security@nounxlab.com`.
- **License:** **AGPL-3.0-only** ([LICENSE](./LICENSE)). See [EDITION.md](./EDITION.md) and [COMMERCIAL.md](./docs/COMMERCIAL.md) for commercial licensing & trademark terms ([TRADEMARK.md](./docs/TRADEMARK.md)).

Copyright © 2026 NounX Lab / Thanabordee N.
