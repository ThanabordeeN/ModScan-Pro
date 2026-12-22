"use client";

import { useState, useEffect } from "react";
import {
  AlertTriangle,
  ClipboardList,
  Download,
  MessageSquare,
  RefreshCw,
  Trash2,
  Info,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitCompare,
  Camera,
  Activity,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useModbus } from "@/context/ModbusContext";
import { useProject } from "@/context/ProjectContext";
import type { TranslationKey } from "@/lib/i18n";
import { diagnosticAPI, isElectron } from "@/lib/electron-api";
import { getWindowItem, setWindowItem } from "@/lib/window-storage";
import {
  captureDiagnosticSnapshot,
  compareSessionSnapshots,
  type DiagnosticSnapshot,
} from "@/lib/session-recorder";
import type {
  OperationalErrorLog,
  ActionLog,
  FeedbackCategory,
  AppInfo,
  ModbusFrameLog,
} from "@/types/diagnostic";
import type { ModbusQueueStats } from "@/types/electron-api";

const SEVERITY_COLOR: Record<string, string> = {
  info: "text-blue-500",
  warning: "text-yellow-500",
  error: "text-red-500",
  critical: "text-red-700 font-bold",
};

const RISK_COLOR: Record<string, string> = {
  low: "text-green-500",
  medium: "text-yellow-500",
  high: "text-red-500",
};

type Tab = "errors" | "actions" | "frames" | "snapshots" | "feedback" | "info";

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(iso).toLocaleDateString();
}

function ErrorRow({ entry }: { entry: OperationalErrorLog }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-app-border rounded-instrument-sm overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
      >
        <span
          className={`text-xs font-semibold uppercase mt-0.5 w-16 flex-shrink-0 ${SEVERITY_COLOR[entry.severity] ?? "text-slate-500"}`}
        >
          {entry.severity}
        </span>
        <span className="text-xs text-app-muted w-20 flex-shrink-0">
          {timeAgo(entry.timestamp)}
        </span>
        <span className="text-xs text-slate-400 w-20 flex-shrink-0">
          {entry.module}
        </span>
        <span className="text-sm text-app-text flex-1">{entry.userMessage}</span>
        {open ? (
          <ChevronDown className="w-4 h-4 text-app-muted flex-shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-app-muted flex-shrink-0" />
        )}
      </button>
      {open && (
        <div className="px-4 pb-4 border-t border-app-border bg-slate-50 dark:bg-slate-900/50 space-y-2">
          <div className="text-xs text-app-muted mt-2">
            <span className="font-mono">{new Date(entry.timestamp).toISOString()}</span>
            {" · "}
            <span>{entry.action}</span>
          </div>
          {entry.rawError && (
            <pre className="text-xs text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded p-2 overflow-x-auto whitespace-pre-wrap font-mono">
              {entry.rawError}
            </pre>
          )}
          {entry.context && Object.keys(entry.context).length > 0 && (
            <pre className="text-xs text-app-muted bg-app-bg rounded p-2 overflow-x-auto font-mono">
              {JSON.stringify(entry.context, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function ActionRow({
  entry,
  t,
}: {
  entry: ActionLog;
  t: (k: TranslationKey) => string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 border-b border-app-border last:border-0">
      <span className="text-xs text-app-muted w-20 flex-shrink-0">
        {timeAgo(entry.timestamp)}
      </span>
      <span
        className={`text-xs font-semibold w-14 flex-shrink-0 ${RISK_COLOR[entry.riskLevel] ?? "text-slate-500"}`}
      >
        {entry.riskLevel}
      </span>
      <span className="text-xs text-slate-400 w-20 flex-shrink-0">
        {entry.module}
      </span>
      <span className="text-sm text-app-text flex-1 font-mono">
        {entry.action}
      </span>
      <span className="text-xs text-app-muted flex-1 hidden md:block">
        {entry.description}
      </span>
      {entry.result && (
        <span
          className={`text-xs font-semibold ${
            entry.result === "success"
              ? "text-green-500"
              : entry.result === "failed"
                ? "text-red-500"
                : "text-slate-400"
          }`}
        >
          {t(`diag_col_result`)} : {entry.result}
        </span>
      )}
    </div>
  );
}

export default function DiagnosticsPage() {
  const { t } = useLanguage();
  const { scannedDevices } = useModbus();
  const { deviceAliases } = useProject();

  const [tab, setTab] = useState<Tab>("errors");
  const [errors, setErrors] = useState<OperationalErrorLog[]>([]);
  const [actions, setActions] = useState<ActionLog[]>([]);
  const [frames, setFrames] = useState<ModbusFrameLog[]>([]);
  const [commStats, setCommStats] = useState<ModbusQueueStats | null>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = getWindowItem("modscan_comm_stats");
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }
    return null;
  });
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const [snapshots, setSnapshots] = useState<DiagnosticSnapshot[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = getWindowItem("modscan_diag_snapshots");
        return saved ? JSON.parse(saved) : [];
      } catch {
        return [];
      }
    }
    return [];
  });
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [baselineId, setBaselineId] = useState("");
  const [currentId, setCurrentId] = useState("");

  const [feedbackCategory, setFeedbackCategory] =
    useState<FeedbackCategory>("bug");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackIncludeDiag, setFeedbackIncludeDiag] = useState(true);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const [errRes, actRes, frameRes, infoRes] = await Promise.all([
      diagnosticAPI.getErrors(200),
      diagnosticAPI.getActions(200),
      diagnosticAPI.getFrames(100),
      diagnosticAPI.getInfo(),
    ]);
    if (errRes.success) setErrors(errRes.errors);
    if (actRes.success) setActions(actRes.actions);
    if (frameRes.success) setFrames(frameRes.frames);
    if (infoRes.success) setAppInfo(infoRes.info);
    try {
      const rawStats = getWindowItem("modscan_comm_stats");
      if (rawStats) setCommStats(JSON.parse(rawStats));
    } catch { /* ignore */ }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      diagnosticAPI.getErrors(200),
      diagnosticAPI.getActions(200),
      diagnosticAPI.getFrames(100),
      diagnosticAPI.getInfo(),
    ]).then(([errRes, actRes, frameRes, infoRes]) => {
      if (!active) return;
      if (errRes.success) setErrors(errRes.errors);
      if (actRes.success) setActions(actRes.actions);
      if (frameRes.success) setFrames(frameRes.frames);
      if (infoRes.success) setAppInfo(infoRes.info);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleExportBundle() {
    setExporting(true);
    setExportMsg(null);
    const res = await diagnosticAPI.exportBundle();
    setExporting(false);
    if (res.cancelled) return;
    setExportMsg(
      res.success
        ? `${t("diag_export_success")} ${res.filePath}`
        : `${t("diag_export_error")} ${res.error}`,
    );
  }

  async function handleClearErrors() {
    await diagnosticAPI.clearErrors();
    setErrors([]);
  }

  async function handleClearActions() {
    await diagnosticAPI.clearActions();
    setActions([]);
  }

  function persistSnapshots(next: DiagnosticSnapshot[]) {
    setSnapshots(next);
    setWindowItem("modscan_diag_snapshots", JSON.stringify(next));
  }

  useEffect(() => {
    const onSnapSync = (ev: Event) => {
      const next = (ev as CustomEvent<DiagnosticSnapshot[]>).detail;
      if (Array.isArray(next)) setSnapshots(next);
    };
    window.addEventListener("modscan:snapshots-sync", onSnapSync);
    return () => window.removeEventListener("modscan:snapshots-sync", onSnapSync);
  }, []);

  function handleCaptureSnapshot() {
    let totalRequests: number | undefined;
    let timeoutCount: number | undefined;
    try {
      const rawStats = getWindowItem("modscan_comm_stats");
      if (rawStats) {
        const parsed = JSON.parse(rawStats) as { totalRequests?: number; timeoutCount?: number };
        if (typeof parsed.totalRequests === "number") totalRequests = parsed.totalRequests;
        if (typeof parsed.timeoutCount === "number") timeoutCount = parsed.timeoutCount;
      }
    } catch { /* ignore */ }

    const snap = captureDiagnosticSnapshot({
      label: snapshotLabel || `Snapshot #${snapshots.length + 1}`,
      scannedDevices,
      deviceAliases,
      errors,
      totalRequests,
      timeoutCount,
    });
    const next = [snap, ...snapshots].slice(0, 20);
    persistSnapshots(next);
    setSnapshotLabel("");
    if (!baselineId && next.length >= 2) {
      setBaselineId(next[1].id);
      setCurrentId(next[0].id);
    } else if (!currentId) {
      setCurrentId(snap.id);
    }
  }

  const baselineSnap = snapshots.find((s) => s.id === baselineId) || snapshots[1] || null;
  const currentSnap = snapshots.find((s) => s.id === currentId) || snapshots[0] || null;
  const comparison =
    baselineSnap && currentSnap && baselineSnap.id !== currentSnap.id
      ? compareSessionSnapshots(baselineSnap, currentSnap)
      : null;

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!feedbackMessage.trim()) return;
    setSubmittingFeedback(true);
    setFeedbackMsg(null);
    const res = await diagnosticAPI.submitFeedback({
      category: feedbackCategory,
      userMessage: feedbackMessage,
      includeDiagnostics: feedbackIncludeDiag,
    });
    setSubmittingFeedback(false);
    if (res.cancelled) return;
    if (res.success) {
      setFeedbackMsg(`${t("diag_export_success")} ${res.filePath}`);
      setFeedbackMessage("");
    } else {
      setFeedbackMsg(`${t("diag_export_error")} ${res.error}`);
    }
  }

  const feedbackCategories: { value: FeedbackCategory; labelKey: TranslationKey }[] = [
    { value: "bug", labelKey: "diag_feedback_cat_bug" },
    { value: "device_not_found", labelKey: "diag_feedback_cat_device" },
    { value: "read_error", labelKey: "diag_feedback_cat_read" },
    { value: "write_error", labelKey: "diag_feedback_cat_write" },
    { value: "ui_issue", labelKey: "diag_feedback_cat_ui" },
    { value: "feature_request", labelKey: "diag_feedback_cat_feature" },
    { value: "other", labelKey: "diag_feedback_cat_other" },
  ];

  const tabs: { id: Tab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: "errors", label: t("diag_tab_errors"), icon: AlertTriangle, count: errors.length },
    { id: "actions", label: t("diag_tab_actions"), icon: ClipboardList, count: actions.length },
    { id: "frames", label: "TX/RX Frames", icon: Activity, count: frames.length },
    { id: "snapshots", label: "Snapshots", icon: GitCompare, count: snapshots.length },
    { id: "feedback", label: t("diag_tab_feedback"), icon: MessageSquare },
    { id: "info", label: t("diag_tab_info"), icon: Info },
  ];

  const infoRows: { labelKey: TranslationKey; value: string }[] = appInfo
    ? [
        { labelKey: "diag_info_version", value: appInfo.appVersion },
        { labelKey: "diag_info_os", value: appInfo.os },
        { labelKey: "diag_info_electron", value: appInfo.electronVersion },
        { labelKey: "diag_info_node", value: appInfo.nodeVersion },
        { labelKey: "diag_info_platform", value: appInfo.platform },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-app-text">{t("diag_title")}</h1>
          <p className="text-sm text-app-muted mt-1">{t("diag_subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 rounded-instrument-sm border border-app-border text-sm text-app-muted hover:text-app-text hover:border-slate-400 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {t("diag_refresh")}
          </button>
          {isElectron() && (
            <button
              onClick={handleExportBundle}
              disabled={exporting}
              className="flex items-center gap-2 px-4 py-2 rounded-instrument-sm bg-app-text text-app-surface text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <Download className="w-4 h-4" />
              {exporting ? t("diag_exporting") : t("diag_export_bundle")}
            </button>
          )}
        </div>
      </div>

      {exportMsg && (
        <div
          className={`text-sm px-4 py-2.5 rounded-instrument-sm border ${
            exportMsg.startsWith(t("diag_export_error"))
              ? "border-red-300 text-red-600 bg-red-50 dark:bg-red-900/20"
              : "border-green-300 text-green-700 bg-green-50 dark:bg-green-900/20"
          }`}
        >
          {exportMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-app-border">
        {tabs.map((tab_item) => {
          const Icon = tab_item.icon;
          return (
            <button
              key={tab_item.id}
              onClick={() => setTab(tab_item.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                tab === tab_item.id
                  ? "border-app-text text-app-text"
                  : "border-transparent text-app-muted hover:text-app-text"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab_item.label}
              {tab_item.count !== undefined && tab_item.count > 0 && (
                <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-slate-100 dark:bg-slate-700 text-app-muted">
                  {tab_item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Error Log */}
      {tab === "errors" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-app-muted">
              {errors.length === 0
                ? t("diag_errors_none")
                : t("diag_errors_count").replace("{n}", String(errors.length))}
            </p>
            {errors.length > 0 && (
              <button
                onClick={handleClearErrors}
                className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t("diag_clear")}
              </button>
            )}
          </div>
          {errors.length === 0 ? (
            <div className="text-center py-16 text-app-muted">
              <AlertTriangle className="w-8 h-8 mx-auto mb-3 opacity-30" />
              <p className="text-sm">{t("diag_errors_empty")}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {errors.map((e) => (
                <ErrorRow key={e.id} entry={e} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Action History */}
      {tab === "actions" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-app-muted">
              {actions.length === 0
                ? t("diag_actions_none")
                : t("diag_actions_count").replace("{n}", String(actions.length))}
            </p>
            {actions.length > 0 && (
              <button
                onClick={handleClearActions}
                className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t("diag_clear")}
              </button>
            )}
          </div>
          {actions.length === 0 ? (
            <div className="text-center py-16 text-app-muted">
              <ClipboardList className="w-8 h-8 mx-auto mb-3 opacity-30" />
              <p className="text-sm">{t("diag_actions_empty")}</p>
            </div>
          ) : (
            <div className="border border-app-border rounded-instrument-sm overflow-hidden">
              <div className="flex items-center gap-3 px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-b border-app-border text-xs font-semibold text-app-muted uppercase tracking-wider">
                <span className="w-20">{t("diag_col_time")}</span>
                <span className="w-14">{t("diag_col_risk")}</span>
                <span className="w-20">{t("diag_col_module")}</span>
                <span className="flex-1">{t("diag_col_action")}</span>
                <span className="flex-1 hidden md:block">{t("diag_col_desc")}</span>
                <span className="w-20 text-right">{t("diag_col_result")}</span>
              </div>
              {actions.map((a) => (
                <ActionRow key={a.id} entry={a} t={t} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TX/RX Wire Frame Inspector & Poller Health */}
      {tab === "frames" && (
        <div className="space-y-4">
          {commStats && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
              <div className="p-3 border border-app-border rounded-instrument-sm bg-app-surface">
                <div className="text-xs text-app-muted">Total Requests</div>
                <div className="font-mono font-bold text-app-text">{commStats.totalRequests}</div>
              </div>
              <div className="p-3 border border-app-border rounded-instrument-sm bg-app-surface">
                <div className="text-xs text-app-muted">Timeout Rate</div>
                <div className="font-mono font-bold text-app-text">
                  {commStats.totalRequests > 0
                    ? `${((commStats.timeoutCount / commStats.totalRequests) * 100).toFixed(2)}%`
                    : "0%"}
                </div>
              </div>
              <div className="p-3 border border-app-border rounded-instrument-sm bg-app-surface">
                <div className="text-xs text-app-muted">Keep-Alive Reuses</div>
                <div className="font-mono font-bold text-instrument-ok">{commStats.keepAliveReuses ?? 0}</div>
              </div>
              <div className="p-3 border border-app-border rounded-instrument-sm bg-app-surface">
                <div className="text-xs text-app-muted">Block Reads Saved</div>
                <div className="font-mono font-bold text-instrument-accent">{commStats.coalescedSaves ?? 0}</div>
              </div>
              <div className="p-3 border border-app-border rounded-instrument-sm bg-app-surface">
                <div className="text-xs text-app-muted">Reconnects</div>
                <div className="font-mono font-bold text-app-text">{commStats.reconnectCount ?? 0}</div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <p className="text-sm text-app-muted">
              {frames.length === 0
                ? "No Modbus TX/RX frames captured yet. Start polling on Read & Poll in Electron mode to inspect live wire bytes."
                : `Showing ${frames.length} most recent TX/RX frames with wire diagnosis hints.`}
            </p>
            {frames.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await diagnosticAPI.clearFrames();
                  setFrames([]);
                }}
                className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t("diag_clear")}
              </button>
            )}
          </div>

          {frames.length > 0 && (
            <div className="border border-app-border rounded-instrument-sm overflow-x-auto bg-app-surface">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-[var(--surface-2)] border-b border-app-border text-app-muted">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">ID / FC / Addr</th>
                    <th className="px-3 py-2">TX Hex</th>
                    <th className="px-3 py-2">RX Hex</th>
                    <th className="px-3 py-2">RTT</th>
                    <th className="px-3 py-2 font-sans">Diagnosis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-app-border">
                  {frames.map((f) => (
                    <tr key={f.id} className={f.ok ? "" : "bg-red-50/40 dark:bg-red-900/10"}>
                      <td className="px-3 py-2 text-app-muted whitespace-nowrap">
                        {new Date(f.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-app-text">
                        ID {f.slaveId} · FC0{f.functionCode} @{f.address}×{f.quantity}
                      </td>
                      <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400 break-all">
                        {f.txHex || "—"}
                      </td>
                      <td className="px-3 py-2 text-cyan-600 dark:text-cyan-400 break-all">
                        {f.rxHex || "(none)"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{f.latencyMs}ms</td>
                      <td className="px-3 py-2 font-sans text-app-muted">
                        {f.diagnosisHint}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Session Snapshots & Comparison */}
      {tab === "snapshots" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row gap-3 items-end p-4 border border-app-border rounded-instrument-sm bg-app-surface">
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium text-app-muted mb-1">
                Snapshot Label
              </label>
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="e.g. Initial Commissioning / PM Check 2026"
                className="w-full px-3 py-2 rounded-instrument-sm border border-app-border bg-app-bg text-sm text-app-text"
              />
            </div>
            <button
              type="button"
              onClick={handleCaptureSnapshot}
              className="flex items-center gap-2 px-4 py-2 rounded-instrument-sm bg-app-text text-app-surface text-sm font-medium hover:opacity-90"
            >
              <Camera className="w-4 h-4" />
              Capture Snapshot
            </button>
          </div>

          {snapshots.length >= 2 && (
            <div className="p-4 border border-app-border rounded-instrument-sm bg-app-surface space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-app-muted mb-1">Baseline</label>
                  <select
                    value={baselineSnap?.id || ""}
                    onChange={(e) => setBaselineId(e.target.value)}
                    className="w-full px-3 py-2 rounded-instrument-sm border border-app-border bg-app-bg text-sm text-app-text"
                  >
                    {snapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({new Date(s.capturedAt).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-app-muted mb-1">Current</label>
                  <select
                    value={currentSnap?.id || ""}
                    onChange={(e) => setCurrentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-instrument-sm border border-app-border bg-app-bg text-sm text-app-text"
                  >
                    {snapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({new Date(s.capturedAt).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {comparison && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                    <div className="p-3 border border-app-border rounded-instrument-sm">
                      <div className="text-xs text-app-muted">Online Delta</div>
                      <div className="font-mono font-bold text-app-text">
                        {comparison.onlineCountDelta >= 0 ? `+${comparison.onlineCountDelta}` : comparison.onlineCountDelta}
                      </div>
                    </div>
                    <div className="p-3 border border-app-border rounded-instrument-sm">
                      <div className="text-xs text-app-muted">Latency Delta</div>
                      <div className="font-mono font-bold text-app-text">
                        {comparison.averageLatencyDeltaMs !== null
                          ? `${comparison.averageLatencyDeltaMs >= 0 ? "+" : ""}${comparison.averageLatencyDeltaMs} ms`
                          : "—"}
                      </div>
                    </div>
                    <div className="p-3 border border-app-border rounded-instrument-sm">
                      <div className="text-xs text-app-muted">Timeout Rate Delta</div>
                      <div className="font-mono font-bold text-app-text">
                        {comparison.timeoutRateDeltaPercent >= 0 ? `+${comparison.timeoutRateDeltaPercent}%` : `${comparison.timeoutRateDeltaPercent}%`}
                      </div>
                    </div>
                    <div className="p-3 border border-app-border rounded-instrument-sm">
                      <div className="text-xs text-app-muted">Missing Devices</div>
                      <div className="font-mono font-bold text-red-500">
                        {comparison.missingDeviceIds.length > 0
                          ? comparison.missingDeviceIds.map((id) => `ID:${id}`).join(", ")
                          : "None"}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {snapshots.length === 0 ? (
            <div className="text-center py-12 text-app-muted text-sm">
              No diagnostic snapshots captured yet. Capture a baseline after scanning devices to compare performance over time.
            </div>
          ) : (
            <div className="border border-app-border rounded-instrument-sm overflow-hidden">
              {snapshots.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-app-border last:border-0 text-sm"
                >
                  <div>
                    <div className="font-medium text-app-text">{s.label}</div>
                    <div className="text-xs text-app-muted font-mono">
                      {new Date(s.capturedAt).toLocaleString()} · Online {s.onlineCount}/{s.deviceCount} · Avg Latency {s.averageLatencyMs !== null ? `${s.averageLatencyMs}ms` : "—"} · Timeout Rate {s.timeoutRatePercent}%
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => persistSnapshots(snapshots.filter((item) => item.id !== s.id))}
                    className="text-xs text-red-500 hover:text-red-600"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Feedback */}
      {tab === "feedback" && (
        <div className="max-w-xl space-y-4">
          <p className="text-sm text-app-muted">{t("diag_feedback_desc")}</p>
          <form onSubmit={handleSubmitFeedback} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-app-text mb-1.5">
                {t("diag_feedback_category")}
              </label>
              <select
                value={feedbackCategory}
                onChange={(e) =>
                  setFeedbackCategory(e.target.value as FeedbackCategory)
                }
                className="w-full px-3 py-2 rounded-instrument-sm border border-app-border bg-app-surface text-app-text text-sm focus:outline-none focus:ring-2 focus:ring-instrument-accent/40"
              >
                {feedbackCategories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {t(c.labelKey)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-app-text mb-1.5">
                {t("diag_feedback_message")}
              </label>
              <textarea
                value={feedbackMessage}
                onChange={(e) => setFeedbackMessage(e.target.value)}
                rows={5}
                placeholder={t("diag_feedback_message_placeholder")}
                className="w-full px-3 py-2 rounded-instrument-sm border border-app-border bg-app-surface text-app-text text-sm focus:outline-none focus:ring-2 focus:ring-instrument-accent/40 resize-none"
              />
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={feedbackIncludeDiag}
                onChange={(e) => setFeedbackIncludeDiag(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <span className="text-sm text-app-text">
                {t("diag_feedback_include_diag")}
              </span>
            </label>

            {feedbackMsg && (
              <div
                className={`text-sm px-4 py-2.5 rounded-instrument-sm border ${
                  feedbackMsg.startsWith(t("diag_export_error"))
                    ? "border-red-300 text-red-600 bg-red-50 dark:bg-red-900/20"
                    : "border-green-300 text-green-700 bg-green-50 dark:bg-green-900/20"
                }`}
              >
                {feedbackMsg}
              </div>
            )}

            <div className="flex flex-col gap-3">
              <button
                type="submit"
                disabled={
                  submittingFeedback ||
                  !feedbackMessage.trim() ||
                  !isElectron()
                }
                className="flex items-center gap-2 px-4 py-2.5 rounded-instrument-sm bg-app-text text-app-surface text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40 w-fit"
              >
                <Download className="w-4 h-4" />
                {submittingFeedback
                  ? t("diag_feedback_exporting")
                  : t("diag_feedback_export_btn")}
              </button>

              {isElectron() ? (
                <p className="text-sm text-app-muted flex items-center gap-1.5">
                  {t("diag_feedback_discord_hint")}{" "}
                  <a
                    href="https://discord.gg/kBD4uD2XtH"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-500 hover:text-indigo-600 font-medium inline-flex items-center gap-1"
                  >
                    {t("diag_feedback_discord_link")}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              ) : (
                <p className="text-xs text-app-muted">
                  {t("diag_feedback_web_only")}
                </p>
              )}
            </div>
          </form>
        </div>
      )}

      {/* App Info */}
      {tab === "info" && (
        <div className="max-w-lg space-y-3">
          {appInfo ? (
            <div className="border border-app-border rounded-instrument-sm overflow-hidden">
              {infoRows.map((row) => (
                <div
                  key={row.labelKey}
                  className="flex items-center gap-4 px-4 py-3 border-b border-app-border last:border-0"
                >
                  <span className="text-sm text-app-muted w-28 flex-shrink-0">
                    {t(row.labelKey)}
                  </span>
                  <span className="text-sm text-app-text font-mono">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-app-muted">
              <Info className="w-8 h-8 mx-auto mb-3 opacity-30" />
              <p className="text-sm">{t("diag_info_unavailable")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
