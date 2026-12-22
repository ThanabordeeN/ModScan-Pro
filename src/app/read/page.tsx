"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  LayoutGrid,
  Plus,
  Play,
  Square,
  Timer,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Settings2,
  Download,
  Circle,
  Square as StopIcon,
} from "lucide-react";
import ConnectionSettings from "@/components/ConnectionSettings";
import RegisterCard from "@/components/RegisterCard";
import { useModbus } from "@/context/ModbusContext";
import { useLanguage } from "@/context/LanguageContext";
import { useProject } from "@/context/ProjectContext";
import { useTheme } from "@/context/ThemeContext";
import { dashboardAPI, loggerAPI, isElectron, DashboardCardConfig, DashboardStatus } from "@/lib/electron-api";
import { getWindowItem, setWindowItem, removeWindowItem } from "@/lib/window-storage";
import { DashboardCard, PlotDataPoint, INTERVAL_OPTIONS, applyScaling } from "@/types/dashboard";
import { decodeRegisters, FORMAT_REGISTER_COUNT } from "@/lib/modbus-decoder";
import {
  extractReadCardRows,
  buildReadSnapshotCsv,
  toLoggerEntries,
  type ReadExportRow,
} from "@/lib/read-export";
import type { AddressingMode } from "@/lib/modbus-address";

export default function ReadPage() {
  const {
    connection,
    isConnectionReady,
    scannedDevices,
    requestStartProcess,
    demoMode,
    selectedSlaveId,
    setSelectedSlaveId,
  } = useModbus();
  const { t } = useLanguage();
  const { getDeviceDisplayName, getDeviceAlias, registerAliases, deviceAliases } = useProject();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [cards, setCards] = useState<DashboardCard[]>(() => {
    if (typeof window !== "undefined") {
      const saved = getWindowItem("dashboard_cards");
      if (saved) {
        try { return JSON.parse(saved); } catch { /* ignore */ }
      }
    }
    return [];
  });

  const [pollInterval, setPollInterval] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = getWindowItem("dashboard_interval");
      if (saved) return Number(saved);
    }
    return 1000;
  });

  const [pollTimeout, setPollTimeout] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = getWindowItem("dashboard_timeout");
      if (saved) return Number(saved);
    }
    return 1000;
  });

  const [polling, setPolling] = useState(false);
  const [status, setStatus] = useState<DashboardStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [plotData, setPlotData] = useState<Record<string, PlotDataPoint[]>>({});
  const [selectedRegisters, setSelectedRegisters] = useState<Record<string, Set<number>>>({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordCount, setRecordCount] = useState(0);
  const [recordMode, setRecordMode] = useState<"electron" | "memory" | null>(null);
  const [recordBanner, setRecordBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [addressMode, setAddressMode] = useState<AddressingMode>(() => {
    if (typeof window !== "undefined") {
      return getWindowItem("modscan_address_mode") === "1-based" ? "1-based" : "0-based";
    }
    return "0-based";
  });

  const statusTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordBufferRef = useRef<ReadExportRow[]>([]);
  const lastLoggedUpdatedRef = useRef<Record<string, string>>({});

  // Persistence
  useEffect(() => {
    if (typeof window !== "undefined") {
      if (cards.length > 0) setWindowItem("dashboard_cards", JSON.stringify(cards));
      else removeWindowItem("dashboard_cards");
    }
  }, [cards]);

  useEffect(() => {
    if (typeof window !== "undefined") setWindowItem("dashboard_interval", pollInterval.toString());
  }, [pollInterval]);

  useEffect(() => {
    if (typeof window !== "undefined") setWindowItem("dashboard_timeout", pollTimeout.toString());
  }, [pollTimeout]);

  // Demo values builder (inline — only used in this page's polling loop)
  const buildDemoValues = (slaveAddress: number, registerAddress: number, quantity: number, functionCode: number) => {
    const tick = Math.floor(Date.now() / 1000);
    return Array.from({ length: quantity }, (_, idx) => {
      const seed = slaveAddress * 97 + registerAddress + idx * 13 + tick;
      return functionCode === 1 || functionCode === 2 ? seed % 2 : seed % 1000;
    });
  };

  // Polling loop
  useEffect(() => {
    if (polling) {
      statusTimerRef.current = setInterval(async () => {
        const currentStatus = demoMode
          ? {
              running: true,
              interval: pollInterval,
              cards,
              results: Object.fromEntries(
                cards.map((card) => {
                  const online = scannedDevices.some((d) => d.address === Number(card.slaveAddress));
                  return [
                    card.cardId,
                    {
                      success: online,
                      data: online
                        ? buildDemoValues(Number(card.slaveAddress) || 1, Number(card.registerAddress) || 0, Number(card.quantity) || 1, card.functionCode)
                        : null,
                      error: online ? null : "Demo device not found",
                      lastUpdated: new Date().toISOString(),
                      latencyMs: online ? Math.round(5 + Math.random() * 25) : undefined,
                    },
                  ];
                }),
              ),
            }
          : await dashboardAPI.status();

        setStatus(currentStatus);

        const queueStats = (currentStatus as DashboardStatus & { stats?: Record<string, unknown> })?.stats;
        if (queueStats) {
          setWindowItem("modscan_comm_stats", JSON.stringify(queueStats));
        }

        if (currentStatus?.results && Object.keys(currentStatus.results).length > 0) {
          const snapshotRows = extractReadCardRows(
            cards,
            currentStatus.results,
            registerAliases,
            deviceAliases,
          );
          if (snapshotRows.length > 0) {
            setWindowItem("modscan_latest_read_rows", JSON.stringify(snapshotRows));
            window.dispatchEvent(
              new CustomEvent("modscan:read-state", {
                detail: {
                  polling: true,
                  addressMode,
                  cards,
                  latestReadRows: snapshotRows,
                  emitDataEvent: true,
                },
              }),
            );
          }
          if (isRecording) {
            const changedCards = cards.filter((card) => {
              const res = currentStatus.results[card.cardId];
              if (!res?.success || !res.data?.length || !res.lastUpdated) return false;
              if (lastLoggedUpdatedRef.current[card.cardId] === res.lastUpdated) return false;
              lastLoggedUpdatedRef.current[card.cardId] = res.lastUpdated;
              return true;
            });

            if (changedCards.length > 0) {
              const newRows = extractReadCardRows(
                changedCards,
                currentStatus.results,
                registerAliases,
                deviceAliases,
              );
              if (newRows.length > 0) {
                if (recordMode === "electron") {
                  loggerAPI.log(toLoggerEntries(newRows)).catch((err) => {
                    console.error("Continuous CSV log error:", err);
                  });
                } else {
                  recordBufferRef.current.push(...newRows);
                }
                setRecordCount((prev) => prev + newRows.length);
              }
            }
          }

          setPlotData((prev) => {
            const newData = { ...prev };
            const timeStr = new Date().toLocaleTimeString();
            cards.forEach((card) => {
              const selected = selectedRegisters[card.cardId];
              if (!selected || selected.size === 0) return;
              const res = currentStatus.results[card.cardId];
              if (res?.success && res.data && res.data.length > 0) {
                const point: PlotDataPoint = { time: timeStr };
                const fmt = card.decodeFormat || "raw";
                const order = card.byteOrder || "ABCD";
                const regSpan = FORMAT_REGISTER_COUNT[fmt];
                selected.forEach((regIdx) => {
                  if (regIdx < res.data!.length) {
                    const chunk = res.data!.slice(regIdx, regIdx + regSpan);
                    const decoded =
                      chunk.length === regSpan
                        ? decodeRegisters(chunk, fmt, order)
                        : decodeRegisters([res.data![regIdx]], "raw", order);
                    const scaled = applyScaling(
                      decoded.numericValue,
                      fmt,
                      card.scaleFactor,
                      card.scaleOffset,
                      card.unit,
                    );
                    point[`reg_${regIdx}`] =
                      scaled.scaledValue ?? decoded.numericValue ?? res.data![regIdx];
                  }
                });
                newData[card.cardId] = [...(newData[card.cardId] || []), point].slice(-30);
              }
            });
            return newData;
          });
        }
      }, 500);
    } else {
      if (statusTimerRef.current) clearInterval(statusTimerRef.current);
    }
    return () => { if (statusTimerRef.current) clearInterval(statusTimerRef.current); };
  }, [polling, pollInterval, cards, selectedRegisters, demoMode, scannedDevices, isRecording, recordMode, registerAliases, deviceAliases, addressMode]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("modscan:read-state", {
        detail: { polling, addressMode, cards },
      }),
    );
  }, [polling, addressMode, cards]);

  // Attach to active backend polling on mount and listen for real-time automation commands
  useEffect(() => {
    if (!demoMode) {
      dashboardAPI.status().then((s) => {
        if (s?.running) setPolling(true);
      }).catch(() => {});
    }

    const onReadCommand = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        action: string;
        cards?: DashboardCard[];
        mode?: AddressingMode;
        interval?: number;
        timeout?: number;
      }>).detail;
      if (!detail) return;
      switch (detail.action) {
        case "read.addCard":
        case "read.updateCard":
        case "read.removeCard":
        case "read.setCards":
          if (Array.isArray(detail.cards)) setCards(detail.cards);
          break;
        case "read.setAddressMode":
          if (detail.mode) setAddressMode(detail.mode);
          break;
        case "read.setInterval":
          if (typeof detail.interval === "number") setPollInterval(detail.interval);
          if (typeof detail.timeout === "number") setPollTimeout(detail.timeout);
          break;
        case "read.start":
          setError(null);
          setPolling(true);
          break;
        case "read.stop":
          setPolling(false);
          setStatus(null);
          break;
      }
    };
    window.addEventListener("modscan:read-command", onReadCommand);
    return () => window.removeEventListener("modscan:read-command", onReadCommand);
  }, [demoMode]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearInterval(statusTimerRef.current);
      if (recordMode === "electron") {
        loggerAPI.stop().catch(() => {});
      }
    };
  }, [recordMode]);

  const triggerCsvDownload = (csvContent: string, filename: string) => {
    const blob = new Blob([`\uFEFF${csvContent}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const hasReadableData = cards.some(
    (card) => Boolean(status?.results?.[card.cardId]?.success && status.results[card.cardId]?.data?.length),
  );

  const handleExportSnapshotCsv = () => {
    const rows = extractReadCardRows(cards, status?.results, registerAliases, deviceAliases);
    if (rows.length === 0) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    triggerCsvDownload(buildReadSnapshotCsv(rows), `ModScan_Read_Snapshot_${stamp}.csv`);
    setRecordBanner({
      type: "success",
      text: t("dashboard_snapshot_exported").replace("{count}", String(rows.length)),
    });
  };

  const toggleRecording = async () => {
    if (isRecording) {
      setIsRecording(false);
      if (recordMode === "electron") {
        const res = await loggerAPI.stop();
        setRecordMode(null);
        if (res.success && res.filePath) {
          setRecordBanner({
            type: "success",
            text: t("dashboard_log_saved").replace("{path}", res.filePath),
          });
        }
      } else {
        const buffered = recordBufferRef.current;
        setRecordMode(null);
        if (buffered.length > 0) {
          const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
          triggerCsvDownload(buildReadSnapshotCsv(buffered), `ModScan_Read_Log_${stamp}.csv`);
          setRecordBanner({
            type: "success",
            text: t("dashboard_snapshot_exported").replace("{count}", String(buffered.length)),
          });
        }
      }
      return;
    }

    lastLoggedUpdatedRef.current = {};
    recordBufferRef.current = [];
    setRecordCount(0);
    setRecordBanner(null);

    if (isElectron()) {
      const res = await loggerAPI.start();
      if (res.cancelled) return;
      if (!res.success) {
        setRecordBanner({ type: "error", text: res.error || "Failed to start CSV logging" });
        return;
      }
      setRecordMode("electron");
      setIsRecording(true);
    } else {
      setRecordMode("memory");
      setIsRecording(true);
    }
  };

  const removeCard = (cardId: string) =>
    setCards((prev) => prev.filter((c) => c.cardId !== cardId));

  const updateCard = (cardId: string, field: keyof DashboardCard, value: string | number) =>
    setCards((prev) => prev.map((c) => (c.cardId === cardId ? { ...c, [field]: value } : c)));

  const toggleRegisterPlot = (cardId: string, regIndex: number) => {
    setSelectedRegisters((prev) => {
      const current = new Set(prev[cardId] || []);
      if (current.has(regIndex)) current.delete(regIndex);
      else current.add(regIndex);
      return { ...prev, [cardId]: current };
    });
  };

  const addCard = useCallback(
    (slaveId?: number) => {
      const targetId = slaveId ?? selectedSlaveId;
      const alias = getDeviceAlias(targetId);
      const name = alias
        ? `${alias} (ID:${targetId})`
        : slaveId !== undefined
          ? `Device ${slaveId}`
          : `Device ${cards.length + 1}`;
      setCards((prev) => [
        ...prev,
        { cardId: Date.now().toString(), name, slaveAddress: targetId, functionCode: 3, registerAddress: 0, quantity: 10 },
      ]);
    },
    [cards.length, selectedSlaveId, getDeviceAlias],
  );

  const startPolling = useCallback(async () => {
    requestStartProcess("read", async () => {
      if (!isConnectionReady) { setError(t("err_select_port")); return; }
      if (cards.length === 0) { setError(t("dashboard_err_no_cards")); return; }
      setError(null);

      const cardConfigs: DashboardCardConfig[] = cards.map((c) => ({
        cardId: c.cardId,
        slaveAddress: Number(c.slaveAddress) || 1,
        functionCode: c.functionCode,
        registerAddress: Number(c.registerAddress) || 0,
        quantity: Number(c.quantity) || 1,
      }));

      const res = demoMode
        ? { success: true }
        : await dashboardAPI.start({
            cards: cardConfigs,
            connectionConfig: {
              type: connection.type, port: connection.port, baudRate: connection.baudRate,
              parity: connection.parity, stopBits: connection.stopBits, dataBits: connection.dataBits,
              tcpIp: connection.tcpIp, tcpPort: connection.tcpPort,
            },
            interval: pollInterval,
            timeout: pollTimeout,
          });

      if (res.success) setPolling(true);
      else setError(res.error || t("dashboard_failed_start_polling"));
    });
  }, [isConnectionReady, cards, connection, pollInterval, pollTimeout, t, demoMode, requestStartProcess]);

  const stopPolling = async () => {
    if (!demoMode) await dashboardAPI.stop();
    setPolling(false);
    setStatus(null);
  };

  const updatePollingConfig = useCallback(async () => {
    if (!polling || demoMode) return;
    await dashboardAPI.update({
      cards: cards.map((c) => ({
        cardId: c.cardId, slaveAddress: Number(c.slaveAddress) || 1,
        functionCode: c.functionCode, registerAddress: Number(c.registerAddress) || 0, quantity: Number(c.quantity) || 1,
      })),
      interval: pollInterval,
      timeout: pollTimeout,
      connectionConfig: {
        type: connection.type, port: connection.port, baudRate: connection.baudRate,
        parity: connection.parity, stopBits: connection.stopBits, dataBits: connection.dataBits,
        tcpIp: connection.tcpIp, tcpPort: connection.tcpPort,
      },
    });
  }, [polling, cards, pollInterval, pollTimeout, connection, demoMode]);

  useEffect(() => { if (polling) updatePollingConfig(); }, [polling, pollInterval, pollTimeout, updatePollingConfig]);

  const formatTime = (isoStr: string | null) =>
    isoStr ? new Date(isoStr).toLocaleTimeString() : "—";

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-semibold text-app-text">{t("nav_read")}</h1>
        <p className="text-sm text-app-muted mt-0.5">{t("dashboard_subtitle")}</p>
      </div>

      <ConnectionSettings />

      {/* Scanned Devices Quick-Add */}
      {scannedDevices.length > 0 && !polling && (
        <div className="instrument-panel p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-app-text">
              {t("nav_scan") || "Scanned Devices"}
            </h2>
            <span className="text-xs text-app-muted">Click to add as monitoring card</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {scannedDevices.map((device) => {
              const deviceExists = cards.some((c) => c.slaveAddress === device.address);
              return (
                <button
                  key={device.address}
                  onClick={() => { setSelectedSlaveId(device.address); addCard(device.address); }}
                  disabled={deviceExists}
                  className={`flex flex-col items-start p-4 instrument-panel transition-colors text-left w-full relative ${
                    deviceExists
                      ? "bg-[var(--surface-2)] opacity-60 cursor-not-allowed"
                      : "hover:border-instrument-accent/60"
                  }`}
                >
                  {deviceExists && (
                    <div className="absolute top-2 right-2 text-instrument-ok">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  )}
                  <div className={`w-8 h-8 instrument-panel border-instrument-accent/20 flex items-center justify-center mb-3 ${deviceExists ? "bg-app-muted/10 text-app-muted" : "bg-instrument-accent/5 text-instrument-accent"}`}>
                    <span className="font-mono font-bold text-sm">{device.address}</span>
                  </div>
                  <h3 className={`font-semibold text-sm truncate w-full ${deviceExists ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-100"}`}>
                    {getDeviceDisplayName(device.address)}
                  </h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {device.responseTime}ms
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="instrument-panel border border-slate-200 dark:border-slate-700 p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">{t("dashboard_interval")}:</label>
            <select
              value={pollInterval}
              onChange={(e) => setPollInterval(Number(e.target.value))}
              className="px-3 py-1.5 instrument-input border border-slate-300 dark:border-slate-600 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-slate-400"
            >
              {INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">{t("dashboard_timeout")}:</label>
            <input
              type="number"
              value={pollTimeout}
              onChange={(e) => setPollTimeout(e.target.value === "" ? ("" as unknown as number) : Number(e.target.value))}
              onBlur={() => setPollTimeout((prev) => Math.max(100, Number(prev) || 100))}
              className="w-24 px-3 py-1.5 instrument-input border border-slate-300 dark:border-slate-600 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-slate-400"
              min={100}
              step={100}
            />
            <span className="text-xs text-slate-400 dark:text-slate-500">ms</span>
          </div>

          <div className="inline-flex rounded-instrument-sm border border-app-border overflow-hidden text-xs">
            {(["0-based", "1-based"] as AddressingMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setAddressMode(mode);
                  setWindowItem("modscan_address_mode", mode);
                }}
                className={`px-2.5 py-1.5 font-mono transition-colors ${
                  addressMode === mode
                    ? "bg-instrument-accent text-white"
                    : "bg-app-surface text-app-muted hover:text-app-text"
                }`}
                title="Toggle Modbus address display between 0-based protocol offset and 1-based Modicon (40001)"
              >
                {mode === "0-based" ? "0-based" : "40001"}
              </button>
            ))}
          </div>

          <div className="flex-1" />

          <button
            type="button"
            onClick={handleExportSnapshotCsv}
            disabled={!hasReadableData}
            className="instrument-button flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {t("dashboard_export_csv")}
          </button>

          <button
            type="button"
            onClick={toggleRecording}
            disabled={cards.length === 0}
            className={`h-9 px-3.5 rounded-instrument-sm border text-[13px] font-medium flex items-center gap-2 transition-colors disabled:opacity-50 ${
              isRecording
                ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15"
                : "border-app-border bg-app-surface text-app-text hover:bg-[var(--surface-2)]"
            }`}
          >
            {isRecording ? (
              <>
                <StopIcon className="w-3.5 h-3.5 fill-current" />
                {t("dashboard_stop_record_csv")} ({recordCount})
              </>
            ) : (
              <>
                <Circle className="w-3.5 h-3.5 text-red-500 fill-red-500" />
                {t("dashboard_record_csv")}
              </>
            )}
          </button>

          <button
            onClick={() => addCard()}
            disabled={polling}
            className="instrument-button flex items-center gap-2 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {t("dashboard_add_card")}
          </button>

          {!polling ? (
            <button
              onClick={startPolling}
              disabled={!isConnectionReady || cards.length === 0}
              className="instrument-button-primary flex items-center gap-2 disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {t("dashboard_start_polling")}
            </button>
          ) : (
            <button
              onClick={stopPolling}
              className="h-9 px-4 rounded-instrument-sm bg-red-600 hover:bg-red-700 text-white flex items-center gap-2 text-[13px] font-semibold transition-colors"
            >
              <Square className="w-4 h-4" />
              {t("dashboard_stop_polling")}
            </button>
          )}
        </div>

        {polling && (
          <div className="mt-3 flex items-center gap-2 text-sm instrument-accent dark:instrument-accent">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t("dashboard_polling_active")}
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {recordBanner && (
          <div
            className={`mt-3 text-xs px-3 py-2 rounded-instrument-sm border ${
              recordBanner.type === "error"
                ? "border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 bg-red-50/60 dark:bg-red-900/15"
                : "border-app-border text-app-muted bg-[var(--surface-2)]"
            }`}
          >
            {recordBanner.text}
          </div>
        )}
      </div>

      {/* Card Grid */}
      {cards.length === 0 ? (
        <div className="instrument-panel border border-dashed border-slate-300 dark:border-slate-600 p-12 text-center">
          <LayoutGrid className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 dark:text-slate-500 text-sm">{t("dashboard_no_cards")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(380px,1fr))] gap-4">
          {cards.map((card) => (
            <RegisterCard
              key={card.cardId}
              card={card}
              result={status?.results?.[card.cardId]}
              polling={polling}
              isDark={isDark}
              addressingMode={addressMode}
              selectedRegisters={selectedRegisters[card.cardId] || new Set()}
              plotData={plotData[card.cardId] || []}
              onRemove={() => removeCard(card.cardId)}
              onUpdate={(field, value) => updateCard(card.cardId, field, value)}
              onToggleRegisterPlot={(regIdx) => toggleRegisterPlot(card.cardId, regIdx)}
              formatTime={formatTime}
              getDeviceDisplayName={getDeviceDisplayName}
            />
          ))}
        </div>
      )}
    </div>
  );
}
