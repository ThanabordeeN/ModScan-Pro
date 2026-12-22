"use client";

import { useState, useEffect, useRef } from "react";
import {
  FolderOpen,
  Upload,
  Trash2,
  Plus,
  XCircle,
  CheckCircle2,
  Clock,
  Download,
  AppWindow,
  FileSpreadsheet,
  Printer,
} from "lucide-react";
import { useProject } from "@/context/ProjectContext";
import { useModbus } from "@/context/ModbusContext";
import { useLanguage } from "@/context/LanguageContext";
import { windowAPI, diagnosticAPI, isElectron } from "@/lib/electron-api";
import { getWindowItem, setWindowItem } from "@/lib/window-storage";
import {
  exportRegisterMapCsv,
  importRegisterMapCsv,
  exportRegisterMapJson,
  importRegisterMapJson,
} from "@/lib/register-map";
import type { OperationalErrorLog, ActionLog } from "@/types/diagnostic";
import {
  buildCommissioningReportData,
  renderCommissioningReportHtml,
  renderCommissioningReportCsv,
  buildCommissioningReportXlsx,
  suggestExpectedRules,
  type RegisterExpectedRule,
} from "@/lib/commissioning-report";
import type { ReadExportRow } from "@/lib/read-export";
import {
  DEVICE_PROFILES,
  getAllAvailableProfiles,
  getDeviceProfileById,
  mergeProfileIntoWorkspace,
  parseMbmapJson,
  saveStoredCustomProfile,
  setSlaveProfileBinding,
  type DeviceProfile,
} from "@/lib/device-profiles";
import type { DashboardCard } from "@/types/dashboard";

type ProjectTab = "workspace" | "profiles" | "report";

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadBinaryFile(filename: string, bytes: Uint8Array, mimeType: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function ProjectsPage() {
  const { t, language } = useLanguage();
  const {
    currentProject,
    projectFilePath,
    deviceAliases,
    setAlias,
    removeAlias,
    registerAliases,
    setRegisterAliases,
    saveProject,
    loadProject,
    loadProjectFromPath,
    clearProject,
    recentProjects,
    refreshRecentProjects,
  } = useProject();

  const {
    connection,
    setConnection,
    readRanges,
    setReadRanges,
    refreshInterval,
    setRefreshInterval,
    readTimeout,
    setReadTimeout,
    scannedDevices,
    setScannedDevices,
    readData,
    setReadData,
    scanStartAddr,
    setScanStartAddr,
    scanEndAddr,
    setScanEndAddr,
    scanTimeout,
    setScanTimeout,
    selectedRegisters,
    setSelectedRegisters,
    setSelectedSlaveId,
  } = useModbus();

  const [activeTab, setActiveTab] = useState<ProjectTab>("workspace");
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectNotes, setProjectNotes] = useState("");
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [newAliasId, setNewAliasId] = useState(1);
  const [newAliasName, setNewAliasName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [customerName, setCustomerName] = useState(() =>
    typeof window !== "undefined" ? getWindowItem("modscan_report_customer") || "" : "",
  );
  const [engineerName, setEngineerName] = useState(() =>
    typeof window !== "undefined" ? getWindowItem("modscan_report_engineer") || "" : "",
  );
  const [companyName, setCompanyName] = useState(() =>
    typeof window !== "undefined" ? getWindowItem("modscan_report_company") || "" : "",
  );
  const [documentNumber, setDocumentNumber] = useState(() =>
    typeof window !== "undefined" ? getWindowItem("modscan_report_doc") || "" : "",
  );
  const [companyLogoDataUrl, setCompanyLogoDataUrl] = useState(() =>
    typeof window !== "undefined" ? getWindowItem("modscan_report_logo") || "" : "",
  );
  const [expectedRules, setExpectedRules] = useState<Record<string, RegisterExpectedRule>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = getWindowItem("modscan_expected_rules");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch { /* ignore */ }
    return {};
  });
  const [newRuleSlave, setNewRuleSlave] = useState(1);
  const [newRuleFc, setNewRuleFc] = useState<3 | 4>(3);
  const [newRuleAddr, setNewRuleAddr] = useState(0);
  const [newRuleMin, setNewRuleMin] = useState("");
  const [newRuleMax, setNewRuleMax] = useState("");
  const [newRuleUnit, setNewRuleUnit] = useState("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [allProfiles, setAllProfiles] = useState<DeviceProfile[]>(() =>
    getAllAvailableProfiles(),
  );
  const [selectedProfileId, setSelectedProfileId] = useState(DEVICE_PROFILES[0].id);
  const [profileSlaveId, setProfileSlaveId] = useState(1);
  const registerFileInputRef = useRef<HTMLInputElement | null>(null);
  const mbmapFileInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (currentProject) {
      setProjectName(currentProject.name);
      setProjectDescription(currentProject.description || "");
      setProjectNotes(currentProject.notes || "");
    }
  }, [currentProject]);

  useEffect(() => {
    const onProjectsSync = () => {
      const savedProj = getWindowItem("modscan_report_project");
      if (savedProj) setProjectName(savedProj);
      setCompanyName(getWindowItem("modscan_report_company") || "");
      setDocumentNumber(getWindowItem("modscan_report_doc") || "");
      setCustomerName(getWindowItem("modscan_report_customer") || "");
      setEngineerName(getWindowItem("modscan_report_engineer") || "");
    };
    window.addEventListener("modscan:projects-sync", onProjectsSync);
    return () => window.removeEventListener("modscan:projects-sync", onProjectsSync);
  }, []);

  useEffect(() => {
    refreshRecentProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (currentProject?.name) {
      windowAPI.setTitle(currentProject.name);
    }
  }, [currentProject?.name]);

  const showMessage = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    globalThis.setTimeout(() => setMessage(null), 4000);
  };

  const handleSave = async () => {
    if (!projectName.trim()) {
      showMessage("error", t("project_name") + " is required");
      return;
    }

    setIsSaving(true);
    try {
      const result = await saveProject({
        name: projectName.trim(),
        description: projectDescription.trim(),
        notes: projectNotes.trim() || undefined,
        connection,
        devices: deviceAliases,
        readRanges,
        settings: {
          refreshInterval,
          readTimeout,
          selectedRegisters: Array.from(selectedRegisters),
        },
        scanSettings: {
          startAddress: typeof scanStartAddr === "number" ? scanStartAddr : 1,
          endAddress: typeof scanEndAddr === "number" ? scanEndAddr : 247,
          timeout: typeof scanTimeout === "number" ? scanTimeout : 1000,
        },
        scannedDevices,
        readData: readData || undefined,
        topologyLayout: (() => {
          try {
            const saved = getWindowItem("topo_save_default");
            return saved ? JSON.parse(saved) : undefined;
          } catch {
            return undefined;
          }
        })(),
        registerAliases,
      });

      if (result.success) {
        showMessage("success", t("project_save_success"));
        await refreshRecentProjects();
      } else if (result.error !== "cancelled") {
        showMessage("error", result.error || t("project_save_error"));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoad = async () => {
    setIsLoading(true);
    try {
      const result = await loadProject();
      if (result.success) {
        showMessage("success", t("project_load_success"));
      } else if (result.error && result.error !== "cancelled") {
        showMessage("error", result.error || t("project_load_error"));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadRecent = async (filePath: string) => {
    setIsLoading(true);
    try {
      const result = await loadProjectFromPath(filePath);
      if (result.success) {
        showMessage("success", t("project_load_success"));
      } else {
        showMessage("error", result.error || t("project_load_error"));
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (currentProject) {
      if (currentProject.connection) {
        setConnection(currentProject.connection);
      }
      if (currentProject.readRanges && currentProject.readRanges.length > 0) {
        setReadRanges(currentProject.readRanges);
      }
      if (currentProject.settings) {
        if (currentProject.settings.refreshInterval)
          setRefreshInterval(currentProject.settings.refreshInterval);
        if (currentProject.settings.readTimeout)
          setReadTimeout(currentProject.settings.readTimeout);
        if (currentProject.settings.selectedRegisters) {
          setSelectedRegisters(
            new Set(currentProject.settings.selectedRegisters),
          );
        }
      }
      if (currentProject.scanSettings) {
        setScanStartAddr(currentProject.scanSettings.startAddress);
        setScanEndAddr(currentProject.scanSettings.endAddress);
        setScanTimeout(currentProject.scanSettings.timeout);
      }
      if (currentProject.scannedDevices) {
        setScannedDevices(currentProject.scannedDevices);
        if (currentProject.scannedDevices.length > 0) {
          setSelectedSlaveId(currentProject.scannedDevices[0].address);
        }
      }
      if (currentProject.readData) {
        setReadData(currentProject.readData);
      }
      if (currentProject.topologyLayout) {
        setWindowItem(
          "topo_save_default",
          JSON.stringify(currentProject.topologyLayout),
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProject]);

  const handleAddAlias = () => {
    if (!newAliasName.trim()) return;
    setAlias(newAliasId, newAliasName.trim());
    setNewAliasName("");
    setNewAliasId((prev) => prev + 1);
  };

  const handleAddFromScanned = (address: number) => {
    const existing = deviceAliases.find((d) => d.slaveId === address);
    if (!existing) {
      setAlias(address, "");
    }
  };

  const selectedProfile =
    getDeviceProfileById(selectedProfileId) || allProfiles[0] || DEVICE_PROFILES[0];

  const handleApplyProfile = () => {
    let existingCards: DashboardCard[] = [];
    if (typeof window !== "undefined") {
      try {
        const raw = getWindowItem("dashboard_cards");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) existingCards = parsed;
        }
      } catch { /* ignore */ }
    }
    const existingAlias = deviceAliases.find((d) => d.slaveId === profileSlaveId)?.alias;
    const merged = mergeProfileIntoWorkspace(selectedProfile, profileSlaveId, {
      readRanges,
      dashboardCards: existingCards,
      registerAliases,
      existingAlias,
    });
    setAlias(
      merged.deviceAlias.slaveId,
      merged.deviceAlias.alias,
      merged.deviceAlias.description,
      merged.deviceAlias.remark,
    );
    setReadRanges(merged.readRanges);
    setRegisterAliases(merged.registerAliases);
    if (typeof window !== "undefined") {
      setWindowItem("dashboard_cards", JSON.stringify(merged.dashboardCards));
    }
    setSlaveProfileBinding(profileSlaveId, selectedProfile.id);
    showMessage(
      "success",
      `Applied ${selectedProfile.manufacturer} ${selectedProfile.model} to Slave ID ${profileSlaveId} (${merged.dashboardCards.length} Read cards synced)`,
    );
  };

  const handleImportMbmapFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const imported = parseMbmapJson(content);
      saveStoredCustomProfile(imported);
      const updated = getAllAvailableProfiles();
      setAllProfiles(updated);
      setSelectedProfileId(imported.id);
      showMessage(
        "success",
        `Imported ${imported.manufacturer} ${imported.model} (${imported.registers.length} registers)`,
      );
    } catch (err) {
      showMessage(
        "error",
        err instanceof Error ? err.message : "Failed to parse .mbmap.json file",
      );
    } finally {
      if (mbmapFileInputRef.current) mbmapFileInputRef.current.value = "";
    }
  };

  const registerAliasCount = Object.values(registerAliases).filter(
    (v) => v.trim().length > 0,
  ).length;

  const handleExportRegisterCsv = () => {
    const csv = exportRegisterMapCsv(registerAliases, deviceAliases);
    const slug = (projectName.trim() || "modscan-registers")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-");
    downloadTextFile(`${slug}-register-map.csv`, csv, "text/csv;charset=utf-8;");
    showMessage("success", `Exported ${registerAliasCount} register aliases (CSV)`);
  };

  const handleExportRegisterJson = () => {
    const json = exportRegisterMapJson(registerAliases, deviceAliases);
    const slug = (projectName.trim() || "modscan-registers")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-");
    downloadTextFile(`${slug}-register-map.json`, json, "application/json;charset=utf-8;");
    showMessage("success", `Exported ${registerAliasCount} register aliases (JSON)`);
  };

  const handleImportRegisterFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const content = await file.text();
      const result = file.name.toLowerCase().endsWith(".json")
        ? importRegisterMapJson(content)
        : importRegisterMapCsv(content);

      if (result.importedCount === 0) {
        showMessage("error", "No valid register aliases found in file");
        return;
      }

      setRegisterAliases({ ...registerAliases, ...result.aliases });
      showMessage(
        "success",
        `Imported ${result.importedCount} register aliases${result.skippedCount > 0 ? ` (${result.skippedCount} skipped)` : ""}`,
      );
    } catch {
      showMessage("error", "Failed to read register map file");
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 512 * 1024) {
      showMessage("error", "Logo image must be under 512 KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (result) {
        setCompanyLogoDataUrl(result);
        setWindowItem("modscan_report_logo", result);
      }
    };
    reader.readAsDataURL(file);
  };

  const getLatestLiveReadRows = (): ReadExportRow[] => {
    if (typeof window === "undefined") return [];
    const saved = getWindowItem("modscan_latest_read_rows");
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const buildReport = async () => {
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
      } catch {
        // Proceed with workspace data if diagnostic IPC is unavailable
      }
    }

    return buildCommissioningReportData({
      projectName:
        projectName.trim() || currentProject?.name || "Modbus Field Commissioning",
      customerName,
      engineerName,
      companyName,
      companyLogoDataUrl,
      documentNumber,
      notes: projectNotes,
      connection,
      scannedDevices,
      deviceAliases,
      readRanges,
      readData,
      liveReadRows: getLatestLiveReadRows(),
      expectedRules,
      registerAliases,
      errors,
      actions,
    });
  };

  const persistExpectedRules = (next: Record<string, RegisterExpectedRule>) => {
    setExpectedRules(next);
    setWindowItem("modscan_expected_rules", JSON.stringify(next));
  };

  const handleAutoSuggestRules = () => {
    const live = getLatestLiveReadRows();
    const suggested = suggestExpectedRules(live, expectedRules);
    persistExpectedRules(suggested);
    showMessage(
      "success",
      `Loaded ${Object.keys(suggested).length} expected PASS/FAIL threshold rule(s)`,
    );
  };

  const handleAddExpectedRule = () => {
    const min = newRuleMin.trim() !== "" ? Number(newRuleMin) : undefined;
    const max = newRuleMax.trim() !== "" ? Number(newRuleMax) : undefined;
    if (min === undefined && max === undefined) {
      showMessage("error", "Enter at least a Min or Max threshold");
      return;
    }
    const key = `${newRuleSlave}-${newRuleFc}-${newRuleAddr}`;
    const next = {
      ...expectedRules,
      [key]: {
        ...(Number.isFinite(min) ? { min } : {}),
        ...(Number.isFinite(max) ? { max } : {}),
        ...(newRuleUnit.trim() ? { unit: newRuleUnit.trim() } : {}),
      },
    };
    persistExpectedRules(next);
    setNewRuleMin("");
    setNewRuleMax("");
  };

  const handleExportCommissioningHtml = async (openForPrint = false) => {
    setIsGeneratingReport(true);
    try {
      const report = await buildReport();
      const html = renderCommissioningReportHtml(report);
      if (openForPrint) {
        const win = window.open("", "_blank");
        if (win) {
          win.document.open();
          win.document.write(html);
          win.document.close();
          win.focus();
          win.print();
          showMessage("success", "Opened printable commissioning report");
          return;
        }
      }
      const slug = report.projectName
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");
      downloadTextFile(
        `${slug}-commissioning-report.html`,
        html,
        "text/html;charset=utf-8;",
      );
      showMessage("success", "Exported commissioning report (HTML)");
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const handleExportCommissioningCsv = async () => {
    setIsGeneratingReport(true);
    try {
      const report = await buildReport();
      const csv = renderCommissioningReportCsv(report);
      const slug = report.projectName
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");
      downloadTextFile(
        `${slug}-commissioning-report.csv`,
        csv,
        "text/csv;charset=utf-8;",
      );
      showMessage("success", "Exported commissioning report (CSV)");
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const handleExportCommissioningXlsx = async () => {
    setIsGeneratingReport(true);
    try {
      const report = await buildReport();
      const xlsx = buildCommissioningReportXlsx(report);
      const slug = report.projectName
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");
      downloadBinaryFile(
        `${slug}-commissioning-p2p.xlsx`,
        xlsx,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      showMessage("success", "Exported commissioning workbook (.xlsx)");
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const tabs: { id: ProjectTab; label: string }[] = [
    { id: "workspace", label: language === "th" ? "โปรเจกต์ & อุปกรณ์" : "Workspace & Devices" },
    { id: "profiles", label: "Device Profile Library" },
    { id: "report", label: "Commissioning Report" },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Header with Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-app-text">
            {t("project_title")}
          </h1>
          <p className="text-sm text-app-muted mt-0.5">{t("project_subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleLoad}
            disabled={isLoading}
            className="instrument-button flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            {isLoading ? t("common_loading") : t("project_load")}
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving || !projectName.trim()}
            className="instrument-button-primary flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {isSaving ? t("common_loading") : t("project_save")}
          </button>
        </div>
      </div>

      {/* Status Banner */}
      {message && (
        <div
          className={`px-4 py-3 rounded-instrument-sm border flex items-center gap-2.5 text-sm font-medium ${
            message.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Active Project Strip */}
      {currentProject && (
        <div className="instrument-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <FolderOpen className="w-4 h-4 text-instrument-accent shrink-0" />
            <span className="text-sm font-semibold text-app-text truncate">
              {currentProject.name}
            </span>
            <span className="text-xs text-app-muted font-mono">
              {deviceAliases.length} devices · {registerAliasCount} registers
            </span>
            {projectFilePath && (
              <span className="hidden md:inline text-xs text-app-muted font-mono truncate max-w-xs">
                {projectFilePath}
              </span>
            )}
          </div>
          <button
            onClick={clearProject}
            className="text-xs text-app-muted hover:text-red-500 transition-colors"
          >
            {t("project_clear")}
          </button>
        </div>
      )}

      {/* Segmented Control */}
      <div className="inline-flex p-1 rounded-instrument-sm bg-slate-200/60 dark:bg-white/5 border border-app-border">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-[6px] text-xs font-medium transition-all ${
              activeTab === tab.id
                ? "bg-app-surface text-app-text"
                : "text-app-muted hover:text-app-text"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Workspace & Devices (2-column desktop layout) */}
      {activeTab === "workspace" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Project Metadata & Recent */}
          <div className="lg:col-span-5 space-y-6">
            <div className="instrument-panel p-6 space-y-4">
              <h2 className="text-base font-semibold text-app-text">
                {t("project_current")}
              </h2>
              <div>
                <label className="instrument-label mb-1.5">
                  {t("project_name")}
                </label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="My Modbus Project"
                  className="instrument-input w-full"
                />
              </div>
              <div>
                <label className="instrument-label mb-1.5">
                  {t("project_description")}
                </label>
                <input
                  type="text"
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  placeholder="Optional description..."
                  className="instrument-input w-full"
                />
              </div>
              <div>
                <label className="instrument-label mb-1.5">
                  {t("project_topology_notes")}
                </label>
                <textarea
                  value={projectNotes}
                  onChange={(e) => setProjectNotes(e.target.value)}
                  placeholder={t("project_topology_placeholder")}
                  rows={3}
                  className="w-full rounded-instrument-sm border border-[var(--border-strong)] bg-app-surface px-3 py-2 text-sm text-app-text focus:border-instrument-accent focus:outline-none resize-y"
                />
              </div>
            </div>

            {recentProjects.length > 0 && (
              <div className="instrument-panel p-6">
                <h2 className="text-base font-semibold text-app-text flex items-center gap-2 mb-3">
                  <Clock className="w-4 h-4 text-app-muted" />
                  {t("project_recent")}
                </h2>
                <div className="divide-y divide-app-border">
                  {recentProjects.map((project, index) => (
                    <div
                      key={index}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <button
                        onClick={() =>
                          project.filePath ? handleLoadRecent(project.filePath) : null
                        }
                        disabled={!project.filePath || isLoading}
                        className="flex-1 text-left min-w-0 disabled:opacity-50 group"
                      >
                        <p className="text-sm font-medium text-app-text group-hover:text-instrument-accent transition-colors truncate">
                          {project.name}
                        </p>
                        <p className="text-xs text-app-muted truncate">
                          {new Date(project.lastOpened).toLocaleString()}
                        </p>
                      </button>

                      {isElectron() && project.filePath && (
                        <button
                          onClick={() => windowAPI.openNew(project.filePath!)}
                          className="p-1.5 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/10 transition-colors shrink-0"
                          title={t("project_open_new_window")}
                        >
                          <AppWindow className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Device Aliases */}
          <div className="lg:col-span-7 instrument-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-app-text">
                {t("project_devices")}
              </h2>
              <span className="text-xs font-mono text-app-muted">
                {deviceAliases.length} configured
              </span>
            </div>

            {scannedDevices.length > 0 && (
              <div className="p-3 rounded-instrument-sm bg-[var(--surface-2)] border border-app-border">
                <p className="text-xs font-medium text-app-muted mb-2">
                  Add from scanned devices:
                </p>
                <div className="flex flex-wrap gap-2">
                  {scannedDevices.map((device) => {
                    const hasAlias = deviceAliases.some(
                      (d) => d.slaveId === device.address,
                    );
                    return (
                      <button
                        key={device.address}
                        onClick={() => handleAddFromScanned(device.address)}
                        disabled={hasAlias}
                        className={`px-2.5 py-1 rounded-instrument-sm border font-mono text-xs transition-colors ${
                          hasAlias
                            ? "opacity-50 cursor-not-allowed border-app-border text-app-muted"
                            : "border-[var(--border-strong)] bg-app-surface text-app-text hover:border-instrument-accent"
                        }`}
                      >
                        ID {device.address} {hasAlias && "· Added"}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {deviceAliases.length > 0 ? (
              <div className="border border-app-border rounded-instrument-sm overflow-hidden">
                <div className="grid grid-cols-[72px_1fr_1fr_36px] bg-[var(--surface-2)] border-b border-app-border text-xs font-semibold text-app-muted">
                  <div className="px-3 py-2">{t("project_slave_id")}</div>
                  <div className="px-3 py-2 border-l border-app-border">{t("project_alias")}</div>
                  <div className="px-3 py-2 border-l border-app-border">Remark</div>
                  <div className="px-2 py-2 border-l border-app-border" />
                </div>
                {deviceAliases.map((device, i) => (
                  <div
                    key={device.slaveId}
                    className={`grid grid-cols-[72px_1fr_1fr_36px] items-center ${i !== deviceAliases.length - 1 ? "border-b border-app-border" : ""}`}
                  >
                    <div className="px-3 py-2 font-mono font-semibold text-xs text-app-muted">
                      ID {device.slaveId}
                    </div>
                    <div className="border-l border-app-border">
                      <input
                        type="text"
                        value={device.alias}
                        onChange={(e) =>
                          setAlias(
                            device.slaveId,
                            e.target.value,
                            device.description,
                            device.remark,
                          )
                        }
                        placeholder={t("project_alias")}
                        className="w-full px-3 py-2 bg-transparent text-app-text text-sm focus:outline-none"
                      />
                    </div>
                    <div className="border-l border-app-border">
                      <input
                        type="text"
                        value={device.remark || ""}
                        onChange={(e) =>
                          setAlias(
                            device.slaveId,
                            device.alias,
                            device.description,
                            e.target.value,
                          )
                        }
                        placeholder={t("project_device_remark_placeholder")}
                        className="w-full px-3 py-2 bg-transparent text-app-muted text-xs focus:outline-none"
                      />
                    </div>
                    <div className="border-l border-app-border flex items-center justify-center">
                      <button
                        onClick={() => removeAlias(device.slaveId)}
                        className="p-1.5 text-app-muted hover:text-red-500 transition-colors"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-app-muted text-center py-8 border border-dashed border-app-border rounded-instrument-sm">
                {t("project_no_devices")}
              </p>
            )}

            <div className="flex items-end gap-3 pt-3 border-t border-app-border">
              <div className="w-24">
                <label className="instrument-label mb-1.5">
                  {t("project_slave_id")}
                </label>
                <input
                  type="number"
                  min={1}
                  max={247}
                  value={newAliasId}
                  onChange={(e) =>
                    setNewAliasId(
                      Math.min(247, Math.max(1, Number(e.target.value))),
                    )
                  }
                  className="instrument-input w-full"
                />
              </div>
              <div className="flex-1">
                <label className="instrument-label mb-1.5">
                  {t("project_alias")}
                </label>
                <input
                  type="text"
                  value={newAliasName}
                  onChange={(e) => setNewAliasName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddAlias()}
                  placeholder={
                    language === "th"
                      ? "เช่น มิเตอร์ไฟฟ้าหลัก"
                      : "e.g. Main Power Meter"
                  }
                  className="instrument-input w-full"
                />
              </div>
              <button
                onClick={handleAddAlias}
                disabled={!newAliasName.trim()}
                className="instrument-button flex items-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {t("project_add_device")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Device Profile Library & Register Map I/O */}
      {activeTab === "profiles" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 instrument-panel p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-app-text">
                  Device Profile Library ({allProfiles.length} Presets)
                </h2>
                <p className="text-xs text-app-muted mt-1">
                  Apply pre-configured Thailand & global register maps or import any .mbmap.json from mbmap-library.
                </p>
              </div>
              <input
                ref={mbmapFileInputRef}
                type="file"
                accept=".json,.mbmap.json"
                className="hidden"
                onChange={handleImportMbmapFile}
              />
              <button
                type="button"
                onClick={() => mbmapFileInputRef.current?.click()}
                className="instrument-button flex items-center gap-1.5 text-xs whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import .mbmap.json
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-end gap-3">
              <div className="flex-1 w-full">
                <label className="instrument-label mb-1.5">Device Profile</label>
                <select
                  value={selectedProfileId}
                  onChange={(e) => setSelectedProfileId(e.target.value)}
                  className="instrument-input w-full"
                >
                  {allProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.manufacturer} {p.model} — {p.category} ({p.verificationStatus})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-full sm:w-24">
                <label className="instrument-label mb-1.5">Slave ID</label>
                <input
                  type="number"
                  min={1}
                  max={247}
                  value={profileSlaveId}
                  onChange={(e) =>
                    setProfileSlaveId(
                      Math.min(247, Math.max(1, Number(e.target.value))),
                    )
                  }
                  className="instrument-input w-full"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyProfile}
                className="instrument-button-primary flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Apply Profile
              </button>
            </div>

            <div className="rounded-instrument-sm border border-app-border p-4 bg-[var(--surface-2)]">
              <div className="text-xs font-medium text-app-text mb-2">
                {selectedProfile.manualReference} · Default: {selectedProfile.defaultBaudRate} bps / {selectedProfile.defaultParity}
              </div>
              {selectedProfile.firmwareNote && (
                <div className="mb-2.5 px-2.5 py-1.5 rounded-[6px] border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300">
                  Firmware / Variant Note: {selectedProfile.firmwareNote}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {selectedProfile.registers.map((r) => (
                  <span
                    key={`${r.functionCode}-${r.address}`}
                    className="px-2 py-1 rounded-[6px] bg-app-surface border border-app-border font-mono text-[11px] text-app-muted"
                  >
                    FC0{r.functionCode} @{r.address}: {r.name} ({r.unit})
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 instrument-panel p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-app-text">
                Register Map Import / Export
              </h2>
              <p className="text-xs text-app-muted mt-1">
                {registerAliasCount} register {registerAliasCount === 1 ? "alias" : "aliases"} defined. Supports CSV (<code className="font-mono">slaveId,fc,address,alias</code>) and JSON.
              </p>
            </div>

            <input
              ref={registerFileInputRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleImportRegisterFile}
              className="hidden"
            />
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => registerFileInputRef.current?.click()}
                className="instrument-button flex items-center justify-center gap-2 w-full"
              >
                <Upload className="w-4 h-4" />
                Import CSV / JSON
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportRegisterCsv}
                  disabled={registerAliasCount === 0}
                  className="instrument-button flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportRegisterJson}
                  disabled={registerAliasCount === 0}
                  className="instrument-button flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  Export JSON
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Commissioning Report */}
      {activeTab === "report" && (
        <div className="instrument-panel p-6 max-w-3xl space-y-5">
          <div>
            <h2 className="text-base font-semibold text-app-text">
              Commissioning Report & P2P Excel
            </h2>
            <p className="text-xs text-app-muted mt-1">
              Includes scanned devices ({scannedDevices.length}), device aliases ({deviceAliases.length}), register labels ({registerAliasCount}), live read values ({getLatestLiveReadRows().length}), and diagnostic logs.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="instrument-label mb-1.5">Company Name</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => {
                  setCompanyName(e.target.value);
                  setWindowItem("modscan_report_company", e.target.value);
                }}
                placeholder="e.g. ABC Engineering Co., Ltd."
                className="instrument-input w-full"
              />
            </div>
            <div>
              <label className="instrument-label mb-1.5">Document No.</label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => {
                  setDocumentNumber(e.target.value);
                  setWindowItem("modscan_report_doc", e.target.value);
                }}
                placeholder="e.g. COMM-2026-001"
                className="instrument-input w-full"
              />
            </div>
            <div>
              <label className="instrument-label mb-1.5">Customer / Site</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setWindowItem("modscan_report_customer", e.target.value);
                }}
                placeholder="e.g. ABC Manufacturing"
                className="instrument-input w-full"
              />
            </div>
            <div>
              <label className="instrument-label mb-1.5">Field Engineer</label>
              <input
                type="text"
                value={engineerName}
                onChange={(e) => {
                  setEngineerName(e.target.value);
                  setWindowItem("modscan_report_engineer", e.target.value);
                }}
                placeholder="e.g. Thanabordee N."
                className="instrument-input w-full"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <input
              ref={logoFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => logoFileInputRef.current?.click()}
              className="instrument-button flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              {companyLogoDataUrl ? "Change Company Logo" : "Upload Company Logo"}
            </button>
            {companyLogoDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setCompanyLogoDataUrl("");
                  setWindowItem("modscan_report_logo", "");
                }}
                className="instrument-button text-app-muted"
              >
                Remove Logo
              </button>
            )}
          </div>

          <div className="rounded-instrument-sm border border-app-border p-4 bg-[var(--surface-2)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-app-text">
                  Expected PASS / FAIL Limits ({Object.keys(expectedRules).length})
                </h3>
                <p className="text-[11px] text-app-muted">
                  Define min/max tolerances per <code className="font-mono">Slave-FC-Address</code> for P2P PASS/FAIL/NO DATA verdicts.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoSuggestRules}
                className="instrument-button text-xs px-2.5 py-1"
              >
                Auto-Suggest Limits
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 items-end">
              <div>
                <label className="instrument-label text-[10px] mb-1">Slave</label>
                <input
                  type="number"
                  min={1}
                  max={247}
                  value={newRuleSlave}
                  onChange={(e) => setNewRuleSlave(Number(e.target.value) || 1)}
                  className="instrument-input w-full text-xs"
                />
              </div>
              <div>
                <label className="instrument-label text-[10px] mb-1">FC</label>
                <select
                  value={newRuleFc}
                  onChange={(e) => setNewRuleFc(Number(e.target.value) === 4 ? 4 : 3)}
                  className="instrument-input w-full text-xs"
                >
                  <option value={3}>FC03</option>
                  <option value={4}>FC04</option>
                </select>
              </div>
              <div>
                <label className="instrument-label text-[10px] mb-1">Addr (0-idx)</label>
                <input
                  type="number"
                  min={0}
                  value={newRuleAddr}
                  onChange={(e) => setNewRuleAddr(Math.max(0, Number(e.target.value) || 0))}
                  className="instrument-input w-full text-xs"
                />
              </div>
              <div>
                <label className="instrument-label text-[10px] mb-1">Min</label>
                <input
                  type="number"
                  step="any"
                  value={newRuleMin}
                  onChange={(e) => setNewRuleMin(e.target.value)}
                  placeholder="210"
                  className="instrument-input w-full text-xs"
                />
              </div>
              <div>
                <label className="instrument-label text-[10px] mb-1">Max</label>
                <input
                  type="number"
                  step="any"
                  value={newRuleMax}
                  onChange={(e) => setNewRuleMax(e.target.value)}
                  placeholder="245"
                  className="instrument-input w-full text-xs"
                />
              </div>
              <div>
                <label className="instrument-label text-[10px] mb-1">Unit</label>
                <input
                  type="text"
                  value={newRuleUnit}
                  onChange={(e) => setNewRuleUnit(e.target.value)}
                  placeholder="V / Hz"
                  className="instrument-input w-full text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleAddExpectedRule}
                className="instrument-button-primary text-xs px-2.5 py-1.5"
              >
                + Rule
              </button>
            </div>

            {Object.keys(expectedRules).length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(expectedRules).map(([key, rule]) => (
                  <span
                    key={key}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] bg-app-surface border border-app-border font-mono text-[11px] text-app-text"
                  >
                    <span>
                      {key}: {rule.min ?? "-∞"}..{rule.max ?? "+∞"} {rule.unit || ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...expectedRules };
                        delete next[key];
                        persistExpectedRules(next);
                      }}
                      className="text-app-muted hover:text-instrument-danger"
                      aria-label={`Remove rule ${key}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={handleExportCommissioningXlsx}
              disabled={isGeneratingReport}
              className="instrument-button-primary flex items-center gap-2 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => handleExportCommissioningHtml(true)}
              disabled={isGeneratingReport}
              className="instrument-button flex items-center gap-2 disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={() => handleExportCommissioningHtml(false)}
              disabled={isGeneratingReport}
              className="instrument-button flex items-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Export HTML Report
            </button>
            <button
              type="button"
              onClick={handleExportCommissioningCsv}
              disabled={isGeneratingReport}
              className="instrument-button flex items-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Export CSV Summary
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
