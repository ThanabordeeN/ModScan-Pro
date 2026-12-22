"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useModbus } from "@/context/ModbusContext";
import { useProject } from "@/context/ProjectContext";
import { useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  automationAPI,
  dashboardAPI,
  diagnosticAPI,
  isElectron,
} from "@/lib/electron-api";
import { getWindowItem, setWindowItem, removeWindowItem } from "@/lib/window-storage";
import {
  parseAddressForMode,
  type AddressingMode,
} from "@/lib/modbus-address";
import {
  extractReadCardRows,
  buildReadSnapshotCsv,
  type ReadExportRow,
} from "@/lib/read-export";
import {
  getDeviceProfileById,
  mergeProfileIntoWorkspace,
  setSlaveProfileBinding,
} from "@/lib/device-profiles";
import {
  buildCommissioningReportData,
  buildCommissioningReportXlsx,
  renderCommissioningReportCsv,
  renderCommissioningReportHtml,
} from "@/lib/commissioning-report";
import { captureDiagnosticSnapshot, type DiagnosticSnapshot } from "@/lib/session-recorder";
import type { DashboardCard } from "@/types/dashboard";
import type { ByteOrder, DecodeFormat } from "@/lib/modbus-decoder";
import type { OperationalErrorLog, ActionLog } from "@/types/diagnostic";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function readStoredCards(): DashboardCard[] {
  const saved = getWindowItem("dashboard_cards");
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readStoredLatestRows(): ReadExportRow[] {
  const saved = getWindowItem("modscan_latest_read_rows");
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readStoredSnapshots(): DiagnosticSnapshot[] {
  const saved = getWindowItem("modscan_diag_snapshots");
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Bridges Electron's local HTTP/SSE Automation Server directly to live React UI state
 * so every API command triggers real-time UI updates and returns deterministic results.
 */
export default function AutomationBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const modbus = useModbus();
  const project = useProject();
  const { theme, setTheme } = useTheme();
  const { language, setLanguage } = useLanguage();

  const latestRef = useRef({
    pathname,
    router,
    modbus,
    project,
    theme,
    setTheme,
    language,
    setLanguage,
  });

  useEffect(() => {
    latestRef.current = {
      pathname,
      router,
      modbus,
      project,
      theme,
      setTheme,
      language,
      setLanguage,
    };
  }, [pathname, router, modbus, project, theme, setTheme, language, setLanguage]);

  const syncNow = (extra: Record<string, unknown> = {}) => {
    const ctx = latestRef.current;
    const snapshots = readStoredSnapshots();
    automationAPI.syncState({
      route: ctx.pathname,
      theme: ctx.theme,
      language: ctx.language,
      demoMode: ctx.modbus.demoMode,
      connection: ctx.modbus.connection,
      isConnectionReady: ctx.modbus.isConnectionReady,
      isScanning: ctx.modbus.isScanning,
      scanProgress: ctx.modbus.scanProgress,
      scannedDevices: ctx.modbus.scannedDevices,
      selectedSlaveId: ctx.modbus.selectedSlaveId,
      addressMode:
        getWindowItem("modscan_address_mode") === "1-based" ? "1-based" : "0-based",
      cards: readStoredCards(),
      latestReadRows: readStoredLatestRows(),
      deviceAliases: ctx.project.deviceAliases,
      registerAliases: ctx.project.registerAliases,
      snapshotsCount: snapshots.length,
      ...extra,
    });
  };

  // Sync global UI state changes cleanly
  useEffect(() => {
    syncNow();
  }, [
    pathname,
    theme,
    language,
    modbus.demoMode,
    modbus.connection,
    modbus.isConnectionReady,
    modbus.isScanning,
    modbus.scanProgress,
    modbus.scannedDevices,
    modbus.selectedSlaveId,
    project.deviceAliases,
    project.registerAliases,
  ]);

  // Listen to live Read & Poll events emitted by ReadPage
  useEffect(() => {
    const onReadState = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail || {};
      syncNow({
        polling: detail.polling,
        addressMode: detail.addressMode,
        cards: detail.cards,
        latestReadRows: detail.latestReadRows,
      });
      if (detail.emitDataEvent && Array.isArray(detail.latestReadRows) && detail.latestReadRows.length > 0) {
        automationAPI.emitEvent("read.data", detail.latestReadRows);
      }
    };
    window.addEventListener("modscan:read-state", onReadState);
    return () => window.removeEventListener("modscan:read-state", onReadState);
  }, []);

  // Execute incoming commands from Electron HTTP/SSE server
  useEffect(() => {
    const unsubscribe = automationAPI.onCommand(async ({ id, action, payload }) => {
      const ctx = latestRef.current;
      try {
        let result: unknown = {};

        switch (action) {
          case "navigate": {
            const targetPath = String(payload.path || "/");
            ctx.router.push(targetPath);
            result = { path: targetPath };
            break;
          }

          case "ui.setTheme": {
            const nextTheme = payload.theme === "dark" ? "dark" : "light";
            ctx.setTheme(nextTheme);
            result = { theme: nextTheme };
            break;
          }

          case "ui.setLanguage": {
            const nextLang = payload.language === "th" ? "th" : "en";
            ctx.setLanguage(nextLang);
            result = { language: nextLang };
            break;
          }

          case "demo.set": {
            const enabled = Boolean(payload.enabled);
            ctx.modbus.setDemoMode(enabled);
            result = { demoMode: enabled };
            break;
          }

          case "connection.set": {
            const prev = ctx.modbus.connection;
            const nextConn: typeof prev = {
              ...prev,
              ...(payload.type === "serial" || payload.type === "tcp"
                ? { type: payload.type as "serial" | "tcp" }
                : {}),
              ...(typeof payload.port === "string" ? { port: payload.port } : {}),
              ...(typeof payload.baudRate === "number" ? { baudRate: payload.baudRate } : {}),
              ...(payload.parity === "none" || payload.parity === "even" || payload.parity === "odd"
                ? { parity: payload.parity as "none" | "even" | "odd" }
                : {}),
              ...(payload.stopBits === 1 || payload.stopBits === 2 ? { stopBits: payload.stopBits as 1 | 2 } : {}),
              ...(payload.dataBits === 7 || payload.dataBits === 8 ? { dataBits: payload.dataBits as 7 | 8 } : {}),
              ...(typeof payload.tcpIp === "string" ? { tcpIp: payload.tcpIp } : {}),
              ...(typeof payload.tcpPort === "number" ? { tcpPort: payload.tcpPort } : {}),
            };
            ctx.modbus.setConnection(nextConn);
            result = { connection: nextConn };
            break;
          }

          case "slave.select": {
            const slaveId = Math.max(1, Math.min(247, Number(payload.slaveId) || 1));
            ctx.modbus.setSelectedSlaveId(slaveId);
            result = { slaveId };
            break;
          }

          case "scan.start": {
            const devices = await ctx.modbus.startScan({
              startAddress: typeof payload.startAddress === "number" ? payload.startAddress : undefined,
              endAddress: typeof payload.endAddress === "number" ? payload.endAddress : undefined,
              timeout: typeof payload.timeout === "number" ? payload.timeout : undefined,
              force: true,
            });
            automationAPI.emitEvent("scan.completed", { devices });
            result = { devices, count: devices.length };
            break;
          }

          case "scan.cancel": {
            await ctx.modbus.cancelScan();
            result = { cancelled: true };
            break;
          }

          case "read.addCard": {
            const fc = ([1, 2, 3, 4].includes(Number(payload.functionCode))
              ? Number(payload.functionCode)
              : 3) as 1 | 2 | 3 | 4;
            const currentMode: AddressingMode =
              payload.addressMode === "1-based" || payload.addressMode === "0-based"
                ? payload.addressMode
                : getWindowItem("modscan_address_mode") === "1-based"
                  ? "1-based"
                  : "0-based";
            const rawAddr = Number(payload.registerAddress ?? 0);
            const registerAddress = parseAddressForMode(rawAddr, fc, currentMode);
            const slaveAddress = Math.max(1, Math.min(247, Number(payload.slaveAddress ?? ctx.modbus.selectedSlaveId) || 1));
            const card: DashboardCard = {
              cardId: typeof payload.cardId === "string" && payload.cardId ? payload.cardId : String(Date.now()),
              name: typeof payload.name === "string" && payload.name.trim()
                ? payload.name.trim()
                : ctx.project.getDeviceAlias(slaveAddress)
                  ? `${ctx.project.getDeviceAlias(slaveAddress)} (ID:${slaveAddress})`
                  : `Device ${slaveAddress}`,
              slaveAddress,
              functionCode: fc,
              registerAddress,
              quantity: Math.max(1, Math.min(125, Number(payload.quantity ?? 10) || 10)),
              ...(typeof payload.decodeFormat === "string" ? { decodeFormat: payload.decodeFormat as DecodeFormat } : {}),
              ...(typeof payload.byteOrder === "string" ? { byteOrder: payload.byteOrder as ByteOrder } : {}),
              ...(typeof payload.scaleFactor === "number" ? { scaleFactor: payload.scaleFactor } : {}),
              ...(typeof payload.scaleOffset === "number" ? { scaleOffset: payload.scaleOffset } : {}),
              ...(typeof payload.unit === "string" ? { unit: payload.unit } : {}),
            };
            const cards = [...readStoredCards(), card];
            setWindowItem("dashboard_cards", JSON.stringify(cards));
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action, card, cards } }));
            result = { card, cardsCount: cards.length };
            break;
          }

          case "read.updateCard": {
            const cardId = String(payload.cardId || "");
            const updates = (payload.updates && typeof payload.updates === "object"
              ? payload.updates
              : {}) as Partial<DashboardCard>;
            const cards = readStoredCards().map((c) =>
              c.cardId === cardId ? { ...c, ...updates } : c,
            );
            setWindowItem("dashboard_cards", JSON.stringify(cards));
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action, cardId, updates, cards } }));
            result = { cardId, updated: cards.find((c) => c.cardId === cardId) || null };
            break;
          }

          case "read.removeCard": {
            const cardId = String(payload.cardId || "");
            const cards = readStoredCards().filter((c) => c.cardId !== cardId);
            if (cards.length > 0) setWindowItem("dashboard_cards", JSON.stringify(cards));
            else removeWindowItem("dashboard_cards");
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action, cardId, cards } }));
            syncNow({ cards });
            result = { cardId, cardsCount: cards.length };
            break;
          }

          case "read.clearCards": {
            const slaveFilter =
              typeof payload.slaveAddress === "number" ? Number(payload.slaveAddress) : null;
            const remaining =
              slaveFilter !== null
                ? readStoredCards().filter((c) => Number(c.slaveAddress) !== slaveFilter)
                : [];
            if (remaining.length > 0) setWindowItem("dashboard_cards", JSON.stringify(remaining));
            else removeWindowItem("dashboard_cards");
            window.dispatchEvent(
              new CustomEvent("modscan:read-command", { detail: { action: "read.setCards", cards: remaining } }),
            );
            syncNow({ cards: remaining });
            result = { cleared: true, remainingCount: remaining.length };
            break;
          }

          case "read.setAddressMode": {
            const mode: AddressingMode = payload.mode === "1-based" ? "1-based" : "0-based";
            setWindowItem("modscan_address_mode", mode);
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action, mode } }));
            result = { mode };
            break;
          }

          case "read.setInterval": {
            const interval = typeof payload.interval === "number" ? Math.max(200, payload.interval) : undefined;
            const timeout = typeof payload.timeout === "number" ? Math.max(100, payload.timeout) : undefined;
            if (interval !== undefined) setWindowItem("dashboard_interval", String(interval));
            if (timeout !== undefined) setWindowItem("dashboard_timeout", String(timeout));
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action, interval, timeout } }));
            result = { interval, timeout };
            break;
          }

          case "read.start": {
            const cards = readStoredCards();
            if (cards.length === 0) throw new Error("No monitoring cards configured");
            if (!ctx.modbus.demoMode && !ctx.modbus.isConnectionReady) {
              throw new Error("Modbus connection not configured");
            }
            const interval = Number(getWindowItem("dashboard_interval")) || 1000;
            const timeout = Number(getWindowItem("dashboard_timeout")) || 1000;
            if (!ctx.modbus.demoMode) {
              const startRes = await dashboardAPI.start({
                cards: cards.map((c) => ({
                  cardId: c.cardId,
                  slaveAddress: Number(c.slaveAddress) || 1,
                  functionCode: c.functionCode,
                  registerAddress: Number(c.registerAddress) || 0,
                  quantity: Number(c.quantity) || 1,
                })),
                connectionConfig: ctx.modbus.connection,
                interval,
                timeout,
              });
              if (!startRes.success) throw new Error(startRes.error || "Failed to start polling");
            }
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action } }));
            syncNow({ polling: true, cards });
            result = { polling: true, cardsCount: cards.length };
            break;
          }

          case "read.stop": {
            if (!ctx.modbus.demoMode) await dashboardAPI.stop();
            window.dispatchEvent(new CustomEvent("modscan:read-command", { detail: { action } }));
            syncNow({ polling: false });
            result = { polling: false };
            break;
          }

          case "read.exportCsv": {
            const cards = readStoredCards();
            let rows: ReadExportRow[] = [];
            if (!ctx.modbus.demoMode) {
              const liveStatus = await dashboardAPI.status();
              rows = extractReadCardRows(
                cards,
                liveStatus.results,
                ctx.project.registerAliases,
                ctx.project.deviceAliases,
              );
            }
            if (rows.length === 0) rows = readStoredLatestRows();
            if (rows.length === 0) throw new Error("No live register values available to export");
            const csv = buildReadSnapshotCsv(rows);
            let savedFilePath: string | undefined;
            if (typeof payload.savePath === "string" && payload.savePath.trim()) {
              const saved = await automationAPI.saveOutput(payload.savePath, `\uFEFF${csv}`, "utf8");
              if (!saved.success) throw new Error(saved.error || "Failed to save CSV");
              savedFilePath = saved.filePath;
            }
            result = { rowCount: rows.length, filePath: savedFilePath, csv };
            break;
          }

          case "write.execute": {
            const fc = ([5, 6, 15, 16].includes(Number(payload.functionCode))
              ? Number(payload.functionCode)
              : 6) as 5 | 6 | 15 | 16;
            const slaveAddress = Math.max(1, Math.min(247, Number(payload.slaveAddress ?? ctx.modbus.selectedSlaveId) || 1));
            const rawAddress = Number(payload.address ?? 0);
            const currentMode: AddressingMode =
              payload.addressMode === "1-based" || payload.addressMode === "0-based"
                ? payload.addressMode
                : getWindowItem("modscan_address_mode") === "1-based"
                  ? "1-based"
                  : "0-based";
            const address = parseAddressForMode(rawAddress, fc, currentMode);
            ctx.modbus.setSelectedSlaveId(slaveAddress);
            const writeRes = (await ctx.modbus.handleWrite({
              slaveAddress,
              functionCode: fc,
              address,
              timeout: typeof payload.timeout === "number" ? payload.timeout : 1000,
              value: typeof payload.value === "number" ? payload.value : undefined,
              coilValue: typeof payload.coilValue === "boolean" ? payload.coilValue : undefined,
              values: Array.isArray(payload.values) ? (payload.values as number[]) : undefined,
              coilValues: Array.isArray(payload.coilValues) ? (payload.coilValues as boolean[]) : undefined,
            })) as { success?: boolean; error?: string };

            window.dispatchEvent(
              new CustomEvent("modscan:write-sync", {
                detail: {
                  slaveAddress,
                  functionCode: fc,
                  address,
                  value: payload.value,
                  coilValue: payload.coilValue,
                  success: Boolean(writeRes?.success),
                  error: writeRes?.error,
                },
              }),
            );
            if (!writeRes?.success) throw new Error(writeRes?.error || "Write command failed");
            automationAPI.emitEvent("write.completed", { slaveAddress, functionCode: fc, address });
            result = { success: true, slaveAddress, functionCode: fc, address };
            break;
          }

          case "profile.apply": {
            const profile = getDeviceProfileById(String(payload.profileId || ""));
            if (!profile) throw new Error(`Unknown device profile: ${payload.profileId}`);
            const slaveId = Math.max(1, Math.min(247, Number(payload.slaveId ?? 1) || 1));
            let currentCards: DashboardCard[] = [];
            try {
              const rawCards = getWindowItem("dashboard_cards");
              if (rawCards) {
                const parsed = JSON.parse(rawCards);
                if (Array.isArray(parsed)) currentCards = parsed;
              }
            } catch { /* ignore */ }
            const existingAlias = ctx.project.deviceAliases.find((d) => d.slaveId === slaveId)?.alias;
            const merged = mergeProfileIntoWorkspace(profile, slaveId, {
              readRanges: ctx.modbus.readRanges,
              dashboardCards: currentCards,
              registerAliases: ctx.project.registerAliases,
              existingAlias,
            });
            ctx.project.setAlias(merged.deviceAlias.slaveId, merged.deviceAlias.alias, merged.deviceAlias.description, merged.deviceAlias.remark);
            ctx.modbus.setReadRanges(merged.readRanges);
            ctx.project.setRegisterAliases(merged.registerAliases);
            setWindowItem("dashboard_cards", JSON.stringify(merged.dashboardCards));
            window.dispatchEvent(
              new CustomEvent("modscan:read-command", {
                detail: { action: "read.setCards", cards: merged.dashboardCards },
              }),
            );
            setSlaveProfileBinding(slaveId, profile.id);
            ctx.modbus.setSelectedSlaveId(slaveId);
            syncNow({ cards: merged.dashboardCards });
            window.dispatchEvent(new CustomEvent("modscan:projects-sync"));
            result = {
              profileId: profile.id,
              slaveId,
              readRangeCount: merged.readRanges.length,
              dashboardCardCount: merged.dashboardCards.length,
              registerAliasCount: Object.keys(merged.registerAliases).length,
            };
            break;
          }

          case "alias.setDevice": {
            const slaveId = Math.max(1, Math.min(247, Number(payload.slaveId ?? 1) || 1));
            const alias = String(payload.alias || "").trim();
            if (!alias) throw new Error("alias is required");
            ctx.project.setAlias(
              slaveId,
              alias,
              typeof payload.description === "string" ? payload.description : undefined,
              typeof payload.remark === "string" ? payload.remark : undefined,
            );
            window.dispatchEvent(new CustomEvent("modscan:projects-sync"));
            result = { slaveId, alias };
            break;
          }

          case "alias.setRegisters": {
            const incoming = (payload.aliases && typeof payload.aliases === "object"
              ? payload.aliases
              : {}) as Record<string, string>;
            const next = { ...ctx.project.registerAliases, ...incoming };
            ctx.project.setRegisterAliases(next);
            window.dispatchEvent(new CustomEvent("modscan:projects-sync"));
            result = { totalAliases: Object.keys(next).length };
            break;
          }

          case "project.setMeta": {
            if (typeof payload.companyName === "string") setWindowItem("modscan_report_company", payload.companyName);
            if (typeof payload.documentNumber === "string") setWindowItem("modscan_report_doc", payload.documentNumber);
            if (typeof payload.customerName === "string") setWindowItem("modscan_report_customer", payload.customerName);
            if (typeof payload.engineerName === "string") setWindowItem("modscan_report_engineer", payload.engineerName);
            if (typeof payload.projectName === "string") setWindowItem("modscan_report_project", payload.projectName);
            window.dispatchEvent(new CustomEvent("modscan:projects-sync"));
            result = { updated: true };
            break;
          }

          case "project.exportXlsx":
          case "project.exportReport": {
            let errors: OperationalErrorLog[] = [];
            let actions: ActionLog[] = [];
            if (isElectron()) {
              try {
                const [errRes, actRes] = await Promise.all([
                  diagnosticAPI.getErrors(),
                  diagnosticAPI.getActions(),
                ]);
                errors = errRes.errors || [];
                actions = actRes.actions || [];
              } catch { /* ignore */ }
            }
            let storedRules: Record<string, { min?: number; max?: number; unit?: string }> = {};
            try {
              const rawRules = getWindowItem("modscan_expected_rules");
              if (rawRules) storedRules = JSON.parse(rawRules);
            } catch { /* ignore */ }
            const expectedRules =
              (payload.expectedRules && typeof payload.expectedRules === "object"
                ? (payload.expectedRules as Record<string, { min?: number; max?: number; unit?: string }>)
                : storedRules);

            const report = buildCommissioningReportData({
              projectName:
                getWindowItem("modscan_report_project") ||
                ctx.project.currentProject?.name ||
                "Modbus Field Commissioning",
              companyName: getWindowItem("modscan_report_company") || undefined,
              companyLogoDataUrl: getWindowItem("modscan_report_logo") || undefined,
              documentNumber: getWindowItem("modscan_report_doc") || undefined,
              customerName: getWindowItem("modscan_report_customer") || undefined,
              engineerName: getWindowItem("modscan_report_engineer") || undefined,
              notes: ctx.project.currentProject?.notes || "",
              connection: ctx.modbus.connection,
              scannedDevices: ctx.modbus.scannedDevices,
              deviceAliases: ctx.project.deviceAliases,
              readRanges: ctx.modbus.readRanges,
              readData: ctx.modbus.readData,
              liveReadRows: readStoredLatestRows(),
              expectedRules,
              registerAliases: ctx.project.registerAliases,
              errors,
              actions,
            });

            if (action === "project.exportXlsx") {
              const bytes = buildCommissioningReportXlsx(report);
              const base64 = bytesToBase64(bytes);
              let savedFilePath: string | undefined;
              if (typeof payload.savePath === "string" && payload.savePath.trim()) {
                const saved = await automationAPI.saveOutput(payload.savePath, base64, "base64");
                if (!saved.success) throw new Error(saved.error || "Failed to save .xlsx");
                savedFilePath = saved.filePath;
              }
              result = {
                bytes: bytes.length,
                p2pRows: report.p2pRows.length,
                filePath: savedFilePath,
                base64,
              };
            } else {
              const fmt = payload.format === "csv" ? "csv" : "html";
              const content = fmt === "csv"
                ? renderCommissioningReportCsv(report)
                : renderCommissioningReportHtml(report);
              let savedFilePath: string | undefined;
              if (typeof payload.savePath === "string" && payload.savePath.trim()) {
                const saved = await automationAPI.saveOutput(payload.savePath, content, "utf8");
                if (!saved.success) throw new Error(saved.error || "Failed to save report");
                savedFilePath = saved.filePath;
              }
              result = { format: fmt, filePath: savedFilePath, content };
            }
            break;
          }

          case "snapshot.capture": {
            const existing = readStoredSnapshots();
            const label =
              typeof payload.label === "string" && payload.label.trim()
                ? payload.label.trim()
                : `Snapshot #${existing.length + 1}`;
            let diagErrors: OperationalErrorLog[] = [];
            if (isElectron()) {
              try {
                const errRes = await diagnosticAPI.getErrors(200);
                diagErrors = errRes.errors || [];
              } catch { /* ignore */ }
            }
            const snap = captureDiagnosticSnapshot({
              label,
              scannedDevices: ctx.modbus.scannedDevices,
              deviceAliases: ctx.project.deviceAliases,
              errors: diagErrors,
            });
            const next = [snap, ...existing].slice(0, 20);
            setWindowItem("modscan_diag_snapshots", JSON.stringify(next));
            window.dispatchEvent(new CustomEvent("modscan:snapshots-sync", { detail: next }));
            result = { snapshot: snap, totalSnapshots: next.length };
            break;
          }

          default:
            throw new Error(`Unsupported automation action: ${action}`);
        }

        automationAPI.sendCommandResult({ id, ok: true, result });
        setTimeout(() => syncNow(), 30);
      } catch (err) {
        automationAPI.sendCommandResult({
          id,
          ok: false,
          error: (err as Error).message || "Execution failed",
        });
      }
    });

    return unsubscribe;
  }, []);

  return null;
}
