"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  FolderOpen,
  Upload,
  Trash2,
  Plus,
  XCircle,
  CheckCircle2,
  Download,
  AppWindow,
  FileSpreadsheet,
  Printer,
  FileText,
  Sparkles,
  ImageIcon,
  SlidersHorizontal,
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
import ProfileSelect from "@/components/ProfileSelect";
import {
  buildCommissioningReportData,
  renderCommissioningReportHtml,
  renderCommissioningReportCsv,
  buildCommissioningReportXlsx,
  suggestExpectedRules,
  type RegisterExpectedRule,
  type P2PVerdict,
} from "@/lib/commissioning-report";
import type { ReadExportRow } from "@/lib/read-export";
import {
  getAllAvailableProfiles,
  getDeviceProfileById,
  mergeProfileIntoWorkspace,
  removeProfileFromWorkspace,
  parseMbmapJson,
  saveStoredCustomProfile,
  getSlaveProfileBindings,
  setSlaveProfileBinding,
  clearSlaveProfileBinding,
  type DeviceProfile,
} from "@/lib/device-profiles";
import type { DashboardCard } from "@/types/dashboard";

type ProjectTab = "workspace" | "report";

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

function readDashboardCardsFromStorage(): DashboardCard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = getWindowItem("dashboard_cards");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readLatestLiveRowsFromStorage(): ReadExportRow[] {
  if (typeof window === "undefined") return [];
  try {
    const saved = getWindowItem("modscan_latest_read_rows");
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseRuleKey(key: string): { slaveId: number; fc: number; address: number } | null {
  const parts = key.split("-");
  if (parts.length !== 3) return null;
  const [slaveId, fc, address] = parts.map(Number);
  if (!Number.isFinite(slaveId) || !Number.isFinite(fc) || !Number.isFinite(address)) {
    return null;
  }
  return { slaveId, fc, address };
}

function getVerdictBadgeClass(verdict: P2PVerdict): string {
  switch (verdict) {
    case "passed":
      return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20";
    case "failed":
      return "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20";
    case "no-data":
      return "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20";
    default:
      return "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20";
  }
}

function getVerdictLabel(verdict: P2PVerdict): string {
  switch (verdict) {
    case "passed":
      return "PASS";
    case "failed":
      return "FAIL";
    case "no-data":
      return "NO DATA";
    default:
      return "RECORDED";
  }
}

export default function ProjectsPage() {
  const { t, language } = useLanguage();
  const isTh = language === "th";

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
  const [newAliasRemark, setNewAliasRemark] = useState("");
  const [newAliasProfileId, setNewAliasProfileId] = useState("");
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
    } catch {
      /* ignore */
    }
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
  const [profileBindings, setProfileBindings] = useState<Record<number, string>>(() =>
    getSlaveProfileBindings(),
  );
  const [liveReadRows, setLiveReadRows] = useState<ReadExportRow[]>(() =>
    readLatestLiveRowsFromStorage(),
  );
  const [diagSnapshot, setDiagSnapshot] = useState<{
    errors: OperationalErrorLog[];
    actions: ActionLog[];
  }>({ errors: [], actions: [] });

  const projectNameInputRef = useRef<HTMLInputElement | null>(null);
  const registerFileInputRef = useRef<HTMLInputElement | null>(null);
  const mbmapFileInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const messageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showMessage = useCallback((type: "success" | "error", text: string) => {
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    setMessage({ type, text });
    messageTimerRef.current = globalThis.setTimeout(() => setMessage(null), 4500);
  }, []);

  const refreshDiagnosticsSummary = useCallback(async () => {
    if (!isElectron()) return;
    try {
      const [errRes, actRes] = await Promise.all([
        diagnosticAPI.getErrors(),
        diagnosticAPI.getActions(),
      ]);
      setDiagSnapshot({
        errors: errRes.errors || [],
        actions: actRes.actions || [],
      });
    } catch {
      /* Proceed with local workspace metrics if IPC unavailable */
    }
  }, []);

  useEffect(() => {
    if (currentProject) {
      setProjectName(currentProject.name);
      setProjectDescription(currentProject.description || "");
      setProjectNotes(currentProject.notes || "");
    }
  }, [currentProject]);

  useEffect(() => {
    const syncAll = () => {
      const savedProj = getWindowItem("modscan_report_project");
      if (savedProj) setProjectName(savedProj);
      setCompanyName(getWindowItem("modscan_report_company") || "");
      setDocumentNumber(getWindowItem("modscan_report_doc") || "");
      setCustomerName(getWindowItem("modscan_report_customer") || "");
      setEngineerName(getWindowItem("modscan_report_engineer") || "");
      setProfileBindings(getSlaveProfileBindings());
      setLiveReadRows(readLatestLiveRowsFromStorage());
    };
    const syncLiveRows = () => {
      setLiveReadRows(readLatestLiveRowsFromStorage());
    };
    window.addEventListener("modscan:projects-sync", syncAll);
    window.addEventListener("modscan:read-state", syncLiveRows);
    window.addEventListener("storage", syncLiveRows);
    return () => {
      window.removeEventListener("modscan:projects-sync", syncAll);
      window.removeEventListener("modscan:read-state", syncLiveRows);
      window.removeEventListener("storage", syncLiveRows);
    };
  }, []);

  useEffect(() => {
    refreshRecentProjects();
    refreshDiagnosticsSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === "report") {
      setLiveReadRows(readLatestLiveRowsFromStorage());
      refreshDiagnosticsSummary();
    }
  }, [activeTab, refreshDiagnosticsSummary]);

  useEffect(() => {
    if (currentProject?.name) {
      windowAPI.setTitle(currentProject.name);
    }
  }, [currentProject?.name]);

  useEffect(() => {
    if (!currentProject) return;
    if (currentProject.connection) {
      setConnection(currentProject.connection);
    }
    if (currentProject.readRanges && currentProject.readRanges.length > 0) {
      setReadRanges(currentProject.readRanges);
    }
    if (currentProject.settings) {
      if (currentProject.settings.refreshInterval) {
        setRefreshInterval(currentProject.settings.refreshInterval);
      }
      if (currentProject.settings.readTimeout) {
        setReadTimeout(currentProject.settings.readTimeout);
      }
      if (currentProject.settings.selectedRegisters) {
        setSelectedRegisters(new Set(currentProject.settings.selectedRegisters));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProject]);

  // Keep Next-Add Slave ID out of collision with existing IDs
  useEffect(() => {
    if (deviceAliases.some((d) => d.slaveId === newAliasId)) {
      const maxId = deviceAliases.reduce((m, d) => Math.max(m, d.slaveId), 0);
      setNewAliasId(Math.min(247, maxId + 1));
    }
  }, [deviceAliases, newAliasId]);

  const handleSave = async () => {
    const trimmed = projectName.trim();
    if (!trimmed) {
      setActiveTab("workspace");
      projectNameInputRef.current?.focus();
      showMessage(
        "error",
        isTh
          ? "กรุณากรอกชื่อโปรเจกต์ก่อนบันทึก"
          : `${t("project_name")} is required`,
      );
      return;
    }

    setIsSaving(true);
    try {
      const result = await saveProject({
        name: trimmed,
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

  const applyProfileToSlave = (slaveId: number, profileId: string) => {
    const existingCards = readDashboardCardsFromStorage();
    const profile = profileId ? getDeviceProfileById(profileId) || null : null;

    if (!profile) {
      const cleaned = removeProfileFromWorkspace(slaveId, {
        readRanges,
        dashboardCards: existingCards,
      });
      setReadRanges(cleaned.readRanges);
      if (typeof window !== "undefined") {
        setWindowItem("dashboard_cards", JSON.stringify(cleaned.dashboardCards));
      }
      setProfileBindings(clearSlaveProfileBinding(slaveId));
      showMessage(
        "success",
        isTh
          ? `ล้างโปรไฟล์ของ Slave ID ${slaveId} แล้ว (คงค่าตั้งต้นที่ตั้งไว้เอง)`
          : `Cleared profile for Slave ID ${slaveId} (manual settings preserved)`,
      );
      return;
    }

    const existingDevice = deviceAliases.find((d) => d.slaveId === slaveId);
    const merged = mergeProfileIntoWorkspace(profile, slaveId, {
      readRanges,
      dashboardCards: existingCards,
      registerAliases,
      existingAlias: existingDevice?.alias,
    });
    setAlias(
      merged.deviceAlias.slaveId,
      merged.deviceAlias.alias,
      merged.deviceAlias.description,
      existingDevice?.remark ?? merged.deviceAlias.remark,
    );
    setReadRanges(merged.readRanges);
    setRegisterAliases(merged.registerAliases);
    if (typeof window !== "undefined") {
      setWindowItem("dashboard_cards", JSON.stringify(merged.dashboardCards));
    }
    setProfileBindings(setSlaveProfileBinding(slaveId, profile.id));
    showMessage(
      "success",
      isTh
        ? `เชื่อมโปรไฟล์ ${profile.manufacturer} ${profile.model} กับ ID ${slaveId} แล้ว (${merged.dashboardCards.length} การ์ด)`
        : `Applied ${profile.manufacturer} ${profile.model} to ID ${slaveId} (${merged.dashboardCards.length} Read cards synced)`,
    );
  };

  const handleAddDeviceRow = () => {
    const id = Math.max(1, Math.min(247, Math.round(newAliasId) || 1));
    const trimmedAlias = newAliasName.trim();
    const trimmedRemark = newAliasRemark.trim() || undefined;
    if (newAliasProfileId) {
      if (trimmedAlias || trimmedRemark) {
        setAlias(id, trimmedAlias, undefined, trimmedRemark);
      }
      applyProfileToSlave(id, newAliasProfileId);
    } else {
      setAlias(id, trimmedAlias || `Device ${id}`, undefined, trimmedRemark);
      showMessage(
        "success",
        isTh
          ? `เพิ่มอุปกรณ์ Slave ID ${id} เข้าโปรเจกต์แล้ว`
          : `Added Slave ID ${id} to workspace`,
      );
    }
    setNewAliasName("");
    setNewAliasRemark("");
    setNewAliasProfileId("");
    setNewAliasId((prev) => Math.min(247, prev + 1));
  };

  const handleAddFromScanned = (address: number) => {
    const existing = deviceAliases.find((d) => d.slaveId === address);
    if (!existing) {
      setAlias(address, `Device ${address}`);
    }
  };

  const handleImportMbmapFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const imported = parseMbmapJson(content);
      saveStoredCustomProfile(imported);
      setAllProfiles(getAllAvailableProfiles());
      setNewAliasProfileId(imported.id);
      showMessage(
        "success",
        isTh
          ? `นำเข้า ${imported.manufacturer} ${imported.model} (${imported.registers.length} registers) แล้ว`
          : `Imported ${imported.manufacturer} ${imported.model} (${imported.registers.length} registers)`,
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

  const handleImportRegisterFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      showMessage("error", isTh ? "ไฟล์โลโก้ต้องไม่เกิน 512 KB" : "Logo image must be under 512 KB");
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

  const buildReport = async () => {
    let errors = diagSnapshot.errors;
    let actions = diagSnapshot.actions;
    if (isElectron()) {
      try {
        const [errRes, actRes] = await Promise.all([
          diagnosticAPI.getErrors(),
          diagnosticAPI.getActions(),
        ]);
        errors = errRes.errors || [];
        actions = actRes.actions || [];
      } catch {
        /* Fallback to cached snapshot */
      }
    }

    const liveRows = readLatestLiveRowsFromStorage();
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
      liveReadRows: liveRows,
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
    const live = readLatestLiveRowsFromStorage();
    const suggested = suggestExpectedRules(live, expectedRules);
    persistExpectedRules(suggested);
    showMessage(
      "success",
      isTh
        ? `สร้างเกณฑ์ PASS/FAIL อัตโนมัติแล้ว ${Object.keys(suggested).length} จุด`
        : `Loaded ${Object.keys(suggested).length} expected PASS/FAIL rule(s)`,
    );
  };

  const handleAddExpectedRule = () => {
    const min = newRuleMin.trim() !== "" ? Number(newRuleMin) : undefined;
    const max = newRuleMax.trim() !== "" ? Number(newRuleMax) : undefined;
    if (min === undefined && max === undefined) {
      showMessage(
        "error",
        isTh ? "กรอกค่าต่ำสุด (Min) หรือสูงสุด (Max) อย่างน้อย 1 ช่อง" : "Enter at least a Min or Max threshold",
      );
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

  const updateExpectedRuleBound = (
    key: string,
    field: "min" | "max",
    raw: string,
  ) => {
    const existing = expectedRules[key];
    if (!existing) return;
    const trimmed = raw.trim();
    const num = trimmed === "" ? undefined : Number(trimmed);
    if (trimmed !== "" && !Number.isFinite(num)) return;
    const updated: RegisterExpectedRule = { ...existing };
    if (field === "min") {
      if (num === undefined) delete updated.min;
      else updated.min = num;
    } else {
      if (num === undefined) delete updated.max;
      else updated.max = num;
    }
    persistExpectedRules({ ...expectedRules, [key]: updated });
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

  const livePreviewReport = useMemo(
    () =>
      buildCommissioningReportData({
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
        liveReadRows,
        expectedRules,
        registerAliases,
        errors: diagSnapshot.errors,
        actions: diagSnapshot.actions,
      }),
    [
      projectName,
      currentProject?.name,
      customerName,
      engineerName,
      companyName,
      companyLogoDataUrl,
      documentNumber,
      projectNotes,
      connection,
      scannedDevices,
      deviceAliases,
      readRanges,
      readData,
      liveReadRows,
      expectedRules,
      registerAliases,
      diagSnapshot.errors,
      diagSnapshot.actions,
    ],
  );

  const verdictSummary = useMemo(() => {
    let passed = 0;
    let failed = 0;
    let noData = 0;
    let recorded = 0;
    for (const row of livePreviewReport.p2pRows) {
      if (row.verdict === "passed") passed += 1;
      else if (row.verdict === "failed") failed += 1;
      else if (row.verdict === "no-data") noData += 1;
      else recorded += 1;
    }
    return { passed, failed, noData, recorded };
  }, [livePreviewReport.p2pRows]);

  const scannedByAddress = useMemo(() => {
    const map = new Map<number, number>();
    for (const dev of scannedDevices) {
      map.set(dev.address, dev.responseTime);
    }
    return map;
  }, [scannedDevices]);

  const unmappedScannedDevices = useMemo(
    () =>
      scannedDevices.filter(
        (sd) => !deviceAliases.some((da) => da.slaveId === sd.address),
      ),
    [scannedDevices, deviceAliases],
  );

  const boundProfilesCount = useMemo(
    () => Object.keys(profileBindings).length,
    [profileBindings],
  );

  const ruleEntries = useMemo(
    () => Object.entries(expectedRules),
    [expectedRules],
  );

  const sortedDevices = useMemo(
    () => [...deviceAliases].sort((a, b) => a.slaveId - b.slaveId),
    [deviceAliases],
  );

  const connectionSummaryText =
    connection.type === "tcp"
      ? `TCP ${connection.tcpIp || "127.0.0.1"}:${connection.tcpPort || 502}`
      : `${connection.port || "Serial"} · ${connection.baudRate}`;

  const tabs: { id: ProjectTab; label: string }[] = [
    {
      id: "workspace",
      label: isTh ? "โปรเจกต์และอุปกรณ์" : "Workspace & Devices",
    },
    {
      id: "report",
      label: isTh ? "รายงานส่งมอบ (Report)" : "Commissioning Report",
    },
  ];

  const hasClearableState =
    Boolean(currentProject) ||
    deviceAliases.length > 0 ||
    projectName.trim().length > 0 ||
    projectNotes.trim().length > 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Hidden File Inputs */}
      <input
        ref={mbmapFileInputRef}
        type="file"
        accept=".json,.mbmap.json,application/json"
        onChange={handleImportMbmapFile}
        className="hidden"
      />
      <input
        ref={registerFileInputRef}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        onChange={handleImportRegisterFile}
        className="hidden"
      />
      <input
        ref={logoFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        onChange={handleLogoUpload}
        className="hidden"
      />

      {/* Primary Header Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-app-text">
              {t("project_title")}
            </h1>
            {currentProject ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {currentProject.name}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-app-surface text-app-muted border border-app-border">
                {isTh ? "โปรเจกต์ยังไม่บันทึก" : "Unsaved workspace"}
              </span>
            )}
          </div>
          <p className="text-sm text-app-muted">
            {projectFilePath ? (
              <span className="font-mono text-xs">{projectFilePath}</span>
            ) : (
              t("project_subtitle")
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isElectron() && (
            <button
              onClick={() => windowAPI.openNew()}
              className="instrument-button flex items-center gap-1.5 px-3 text-xs"
            >
              <AppWindow className="w-3.5 h-3.5" />
              {isTh ? "หน้าต่างใหม่" : "New Window"}
            </button>
          )}
          <button
            onClick={handleLoad}
            disabled={isLoading}
            className="instrument-button flex items-center gap-1.5 px-3.5 text-sm"
          >
            <Upload className="w-4 h-4" />
            {isLoading ? t("common_loading") : t("project_load")}
          </button>
          {hasClearableState && (
            <button
              onClick={() => {
                clearProject();
                setProjectName("");
                setProjectDescription("");
                setProjectNotes("");
                showMessage(
                  "success",
                  isTh ? "ล้างข้อมูลโปรเจกต์ปัจจุบันแล้ว" : "Workspace cleared",
                );
              }}
              className="instrument-button flex items-center gap-1.5 px-3 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
              title={isTh ? "ล้างโปรเจกต์ปัจจุบัน" : "Reset current workspace"}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isTh ? "ล้าง" : "Clear"}
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="instrument-button-primary flex items-center gap-1.5 px-4 text-sm disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {isSaving ? t("common_loading") : t("project_save")}
          </button>
        </div>
      </div>

      {/* Inline Status Notification */}
      {message && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${
            message.type === "success"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
              : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {message.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button
            onClick={() => setMessage(null)}
            className="text-xs opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {/* Quiet Unified Summary Strip */}
      <div className="instrument-panel grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-app-border overflow-hidden">
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-app-muted">
            {isTh ? "อุปกรณ์ในโปรเจกต์" : "Devices"}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-semibold tabular-nums text-app-text">
              {deviceAliases.length}
            </span>
            <span className="text-xs text-app-muted tabular-nums">
              {scannedDevices.length} {isTh ? "ออนไลน์" : "online"}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-app-muted">
            {isTh ? "โปรไฟล์และจุดวัด" : "Profiles & Points"}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-semibold tabular-nums text-app-text">
              {livePreviewReport.p2pRows.length}
            </span>
            <span className="text-xs text-app-muted tabular-nums">
              {boundProfilesCount} {isTh ? "โปรไฟล์" : "profiles"} · {registerAliasCount}{" "}
              {isTh ? "ชื่อจุด" : "labels"}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-app-muted">
            {isTh ? "เกณฑ์ตรวจรับ PASS/FAIL" : "Acceptance Rules"}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-semibold tabular-nums text-app-text">
              {ruleEntries.length}
            </span>
            <span className="text-xs text-app-muted tabular-nums">
              {verdictSummary.passed} pass · {verdictSummary.failed} fail
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-app-muted">
            {isTh ? "การเชื่อมต่อ" : "Active Bus"}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-sm font-mono font-medium text-app-text truncate">
              {connectionSummaryText}
            </span>
          </div>
        </div>
      </div>

      {/* Streamlined 2-Tab Segmented Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-app-surface p-1 rounded-xl border border-app-border">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-app-bg text-app-text shadow-xs border border-app-border/70"
                    : "text-app-muted hover:text-app-text border border-transparent"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === "workspace" && livePreviewReport.p2pRows.length > 0 && (
          <button
            onClick={() => setActiveTab("report")}
            className="text-xs font-medium text-app-accent hover:underline flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {isTh
              ? `พร้อมออกรายงาน (${livePreviewReport.p2pRows.length} จุดวัด) →`
              : `Ready for Commissioning Report (${livePreviewReport.p2pRows.length} points) →`}
          </button>
        )}
      </div>

      {/* TAB 1: WORKSPACE & DEVICES */}
      {activeTab === "workspace" && (
        <div className="space-y-6">
          {/* Row 1: Project Identity + Recent Files */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 instrument-panel p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-app-text">
                  {isTh ? "รายละเอียดโปรเจกต์" : "Project Details"}
                </h2>
                <span className="text-[11px] text-app-muted">
                  {isTh ? "บันทึกเป็นไฟล์ .modscan" : "Saved as .modscan"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="instrument-label mb-1">
                    {t("project_name")} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    ref={projectNameInputRef}
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder={isTh ? "เช่น อาคาร A - ระบบไฟฟ้า" : "e.g. Building A Energy Audit"}
                    className="w-full h-9 px-3 text-sm instrument-input"
                  />
                </div>
                <div>
                  <label className="instrument-label mb-1">
                    {t("project_description")}
                  </label>
                  <input
                    type="text"
                    value={projectDescription}
                    onChange={(e) => setProjectDescription(e.target.value)}
                    placeholder={isTh ? "ขอบเขตงาน / อาคาร / ตู้ MDB" : "Panel, line, or site scope"}
                    className="w-full h-9 px-3 text-sm instrument-input"
                  />
                </div>
              </div>

              <div>
                <label className="instrument-label mb-1">
                  {isTh ? "บันทึกหน้างาน / การเดินสาย" : "Field & Wiring Notes"}
                </label>
                <textarea
                  value={projectNotes}
                  onChange={(e) => setProjectNotes(e.target.value)}
                  placeholder={
                    isTh
                      ? "จดบันทึก Bus RS-485, ความยาวสาย, Terminator 120Ω หรือ IP Gateway..."
                      : "Document RS-485 bus topology, cable length, 120Ω termination, or gateway notes..."
                  }
                  rows={2}
                  className="w-full px-3 py-2 text-sm instrument-input resize-none"
                />
              </div>
            </section>

            <section className="lg:col-span-5 instrument-panel p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-app-text">
                  {t("project_recent")}
                </h2>
                <span className="text-xs text-app-muted tabular-nums">
                  {recentProjects.length}
                </span>
              </div>

              {recentProjects.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-4 rounded-xl border border-dashed border-app-border/80 bg-app-bg/40">
                  <FolderOpen className="w-6 h-6 text-app-muted/60 mb-2" />
                  <p className="text-xs text-app-muted max-w-[240px]">
                    {isTh
                      ? "ยังไม่มีประวัติไฟล์ที่เปิดล่าสุด กด Save เพื่อสร้างไฟล์ .modscan ใหม่"
                      : "No recent .modscan files yet. Save this workspace or open an existing project."}
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 overflow-y-auto max-h-48 pr-0.5">
                  {recentProjects.slice(0, 6).map((rp) => (
                    <button
                      key={rp.filePath}
                      onClick={() => handleLoadRecent(rp.filePath)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left border border-transparent hover:border-app-border hover:bg-app-bg/70 transition-colors group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-app-text truncate group-hover:text-app-accent">
                          {rp.name}
                        </div>
                        <div className="text-[11px] font-mono text-app-muted truncate">
                          {rp.filePath}
                        </div>
                      </div>
                      <span className="text-[11px] text-app-muted whitespace-nowrap shrink-0 tabular-nums">
                        {new Date(rp.lastOpened).toLocaleDateString()}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Row 2: Unified Device Directory & Profile Mapping */}
          <section className="instrument-panel overflow-visible">
            <div className="px-5 py-4 border-b border-app-border flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-app-text">
                  {isTh ? "รายการอุปกรณ์และโปรไฟล์" : "Device Directory & Profiles"}
                </h2>
                <p className="text-xs text-app-muted mt-0.5">
                  {isTh
                    ? "ตั้งชื่ออุปกรณ์ หมายเหตุตำแหน่งตู้ และเลือกโปรไฟล์รุ่นอุปกรณ์เพื่อซิงก์การ์ดอ่านค่าให้อัตโนมัติ"
                    : "Edit aliases, site remarks, and assign device profiles directly per Slave ID — syncs Read cards automatically"}
                </p>
              </div>
              <button
                onClick={() => mbmapFileInputRef.current?.click()}
                className="instrument-button flex items-center gap-1.5 px-3 text-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                {isTh ? "นำเข้า .mbmap.json" : "Import .mbmap.json"}
              </button>
            </div>

            {/* Discovered on Bus Strip */}
            {unmappedScannedDevices.length > 0 && (
              <div className="px-5 py-2.5 bg-app-bg/60 border-b border-app-border flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-app-muted">
                  {isTh ? "พบจากการสแกน (คลิกเพื่อเพิ่ม):" : "Discovered on bus (click to add):"}
                </span>
                {unmappedScannedDevices.map((sd) => (
                  <button
                    key={sd.address}
                    onClick={() => handleAddFromScanned(sd.address)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    ID {sd.address}
                    <span className="text-[10px] opacity-75">({sd.responseTime}ms)</span>
                  </button>
                ))}
              </div>
            )}

            {/* Unified Column-Aligned Devices Table */}
            <div className="hidden md:grid md:grid-cols-[108px_minmax(0,1.15fr)_minmax(0,0.95fr)_minmax(0,1.5fr)_84px] gap-x-3 px-5 py-2.5 border-b border-app-border bg-app-bg/40 text-[11px] font-semibold uppercase tracking-wider text-app-muted">
              <div>{isTh ? "สถานะ / ID" : "Status / ID"}</div>
              <div>{isTh ? "ชื่ออุปกรณ์ (Alias)" : "Device Alias"}</div>
              <div>{isTh ? "ตำแหน่ง / หมายเหตุ" : "Location / Remark"}</div>
              <div>{isTh ? "โปรไฟล์อุปกรณ์ (Profile)" : "Assigned Profile"}</div>
              <div className="text-right">{isTh ? "จัดการ" : "Action"}</div>
            </div>

            {sortedDevices.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-app-muted">
                {isTh
                  ? "ยังไม่มีอุปกรณ์ในโปรเจกต์ เพิ่ม Slave ID ด้านล่าง หรือสแกนหาอุปกรณ์ที่หน้าสแกน"
                  : "No devices configured yet. Add a Slave ID below or scan first on the Scan tab."}
              </div>
            ) : (
              <div className="divide-y divide-app-border">
                {sortedDevices.map((dev) => {
                  const onlineLatency = scannedByAddress.get(dev.slaveId);
                  const isOnline = onlineLatency !== undefined;
                  const boundProfileId = profileBindings[dev.slaveId] || "";
                  const boundProfile = boundProfileId
                    ? getDeviceProfileById(boundProfileId)
                    : undefined;

                  return (
                    <div
                      key={dev.slaveId}
                      className="grid grid-cols-1 md:grid-cols-[108px_minmax(0,1.15fr)_minmax(0,0.95fr)_minmax(0,1.5fr)_84px] gap-x-3 gap-y-2.5 px-5 py-3 items-start hover:bg-app-bg/40 transition-colors"
                    >
                      <div className="h-[38px] flex items-center gap-2 whitespace-nowrap min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isOnline ? "bg-emerald-500" : "bg-slate-400/70"
                          }`}
                          title={
                            isOnline
                              ? `Online (${onlineLatency}ms)`
                              : "Offline / Not scanned"
                          }
                        />
                        <span className="font-mono text-sm font-semibold text-app-text">
                          ID {dev.slaveId}
                        </span>
                        {isOnline && (
                          <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                            {onlineLatency}ms
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <input
                          type="text"
                          value={dev.alias}
                          onChange={(e) =>
                            setAlias(
                              dev.slaveId,
                              e.target.value,
                              dev.description,
                              dev.remark,
                            )
                          }
                          placeholder={`Device ${dev.slaveId}`}
                          className="w-full px-2.5 text-sm instrument-input"
                        />
                      </div>

                      <div className="min-w-0">
                        <input
                          type="text"
                          value={dev.remark || ""}
                          onChange={(e) =>
                            setAlias(
                              dev.slaveId,
                              dev.alias,
                              dev.description,
                              e.target.value,
                            )
                          }
                          placeholder={isTh ? "เช่น ตู้ MDB-1" : "e.g. Panel MDB-1"}
                          className="w-full px-2.5 text-sm instrument-input"
                        />
                      </div>

                      <div className="min-w-0">
                        <ProfileSelect
                          profiles={allProfiles}
                          value={boundProfileId}
                          onChange={(nextProfileId) =>
                            applyProfileToSlave(dev.slaveId, nextProfileId)
                          }
                          className="w-full"
                          compact
                          showDetails={false}
                          placeholder={
                            isTh ? "เลือกหรือพิมพ์ค้นหาโปรไฟล์..." : "Type to search profile..."
                          }
                          emptyLabel={
                            isTh
                              ? "— ไม่ใช้โปรไฟล์ (ตั้งค่าเอง / ล้าง) —"
                              : "— No profile (manual / clear) —"
                          }
                          ariaLabel={`Profile for Slave ID ${dev.slaveId}`}
                        />
                        {boundProfile && (
                          <div className="mt-1 text-[11px] text-app-muted truncate">
                            {boundProfile.registers.length} registers
                            {boundProfile.firmwareNote
                              ? ` · ${boundProfile.firmwareNote}`
                              : ""}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center md:justify-end h-[38px]">
                        <button
                          onClick={() => removeAlias(dev.slaveId)}
                          className="p-2 rounded-lg text-app-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          aria-label={`Remove Slave ID ${dev.slaveId}`}
                          title={isTh ? "ลบอุปกรณ์นี้" : "Remove device"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick Add Row — Strictly Aligned to the Same 5 Columns */}
            <div className="grid grid-cols-1 md:grid-cols-[108px_minmax(0,1.15fr)_minmax(0,0.95fr)_minmax(0,1.5fr)_84px] gap-x-3 gap-y-2.5 px-5 py-3.5 bg-app-bg/50 border-t border-app-border items-end">
              <div className="min-w-0">
                <label className="text-[11px] font-medium text-app-muted block mb-1">
                  Slave ID
                </label>
                <input
                  type="number"
                  min={1}
                  max={247}
                  value={newAliasId}
                  onChange={(e) => setNewAliasId(Number(e.target.value))}
                  className="w-full px-2.5 text-sm font-mono instrument-input"
                />
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-medium text-app-muted block mb-1 truncate">
                  {isTh ? "ชื่ออุปกรณ์ (ไม่บังคับ)" : "Alias (optional)"}
                </label>
                <input
                  type="text"
                  value={newAliasName}
                  onChange={(e) => setNewAliasName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddDeviceRow()}
                  placeholder={isTh ? "เช่น มิเตอร์หลักตู้ A" : "e.g. Main Utility Meter"}
                  className="w-full px-2.5 text-sm instrument-input"
                />
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-medium text-app-muted block mb-1 truncate">
                  {isTh ? "ตำแหน่ง / หมายเหตุ" : "Location (optional)"}
                </label>
                <input
                  type="text"
                  value={newAliasRemark}
                  onChange={(e) => setNewAliasRemark(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddDeviceRow()}
                  placeholder={isTh ? "เช่น ตู้ MDB-1" : "e.g. Panel MDB-1"}
                  className="w-full px-2.5 text-sm instrument-input"
                />
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-medium text-app-muted block mb-1 truncate">
                  {isTh ? "โปรไฟล์เริ่มต้น (ไม่บังคับ)" : "Preset Profile (optional)"}
                </label>
                <ProfileSelect
                  profiles={allProfiles}
                  value={newAliasProfileId}
                  onChange={setNewAliasProfileId}
                  className="w-full"
                  compact
                  showDetails={false}
                  placeholder={isTh ? "ไม่เลือก / ค้นหาโปรไฟล์..." : "Optional: search preset..."}
                  emptyLabel={isTh ? "— ไม่เลือกโปรไฟล์ —" : "— Empty (no profile) —"}
                  ariaLabel="Preset profile for new device"
                />
              </div>

              <div className="min-w-0">
                <button
                  onClick={handleAddDeviceRow}
                  className="w-full instrument-button-primary px-2.5 text-sm flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  {isTh ? "เพิ่ม" : "Add"}
                </button>
              </div>
            </div>
          </section>

          {/* Row 3: Register Map Import / Export Utility Bar */}
          <section className="instrument-panel px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-app-bg border border-app-border text-app-muted">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-app-text">
                    {isTh ? "ตารางชื่อ Register (Register Map)" : "Register Map Labels"}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-app-bg border border-app-border text-app-muted">
                    {registerAliasCount}
                  </span>
                </div>
                <p className="text-xs text-app-muted mt-0.5">
                  {isTh
                    ? "นำเข้าหรือส่งออกชื่อจุดวัด CSV/JSON เพื่อแชร์ระหว่างโปรเจกต์"
                    : "Bulk import or export register labels as CSV / JSON across workspaces"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => registerFileInputRef.current?.click()}
                className="instrument-button px-3 text-xs flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                {isTh ? "นำเข้า CSV / JSON" : "Import CSV / JSON"}
              </button>
              <button
                onClick={handleExportRegisterCsv}
                disabled={registerAliasCount === 0}
                className="instrument-button px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                onClick={handleExportRegisterJson}
                disabled={registerAliasCount === 0}
                className="instrument-button px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: COMMISSIONING REPORT WORKBENCH */}
      {activeTab === "report" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Report Branding & Threshold Rules */}
          <div className="lg:col-span-7 space-y-5">
            {/* Document & Company Sign-off */}
            <section className="instrument-panel p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-app-text">
                  {isTh ? "ข้อมูลหัวรายงานและผู้ตรวจรับ" : "Document & Sign-Off Details"}
                </h2>
                <p className="text-xs text-app-muted mt-0.5">
                  {isTh
                    ? "ข้อมูลนี้จะแสดงบนหน้าปกและหัวกระดาษของรายงาน Excel (.xlsx) และ PDF"
                    : "Appears on the cover sheet and sign-off block of exported Excel (.xlsx) & PDF reports"}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="instrument-label mb-1">
                    {isTh ? "ชื่อบริษัท / SI" : "Company / SI Name"}
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      setWindowItem("modscan_report_company", e.target.value);
                    }}
                    placeholder="NounX Lab Engineering"
                    className="w-full h-9 px-3 text-sm instrument-input"
                  />
                </div>

                <div>
                  <label className="instrument-label mb-1">
                    {isTh ? "เลขที่เอกสาร (Doc No.)" : "Document Number"}
                  </label>
                  <input
                    type="text"
                    value={documentNumber}
                    onChange={(e) => {
                      setDocumentNumber(e.target.value);
                      setWindowItem("modscan_report_doc", e.target.value);
                    }}
                    placeholder="COM-2026-001"
                    className="w-full h-9 px-3 text-sm font-mono instrument-input"
                  />
                </div>

                <div>
                  <label className="instrument-label mb-1">
                    {isTh ? "ชื่อลูกค้า / ไซต์งาน" : "Customer / Site"}
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setWindowItem("modscan_report_customer", e.target.value);
                    }}
                    placeholder="ABC Manufacturing"
                    className="w-full h-9 px-3 text-sm instrument-input"
                  />
                </div>

                <div>
                  <label className="instrument-label mb-1">
                    {isTh ? "วิศวกรผู้ทดสอบ" : "Commissioning Engineer"}
                  </label>
                  <input
                    type="text"
                    value={engineerName}
                    onChange={(e) => {
                      setEngineerName(e.target.value);
                      setWindowItem("modscan_report_engineer", e.target.value);
                    }}
                    placeholder="Field Engineer"
                    className="w-full h-9 px-3 text-sm instrument-input"
                  />
                </div>
              </div>

              {/* Logo Upload Row */}
              <div className="pt-2 border-t border-app-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {companyLogoDataUrl ? (
                    <img
                      src={companyLogoDataUrl}
                      alt="Company logo"
                      className="h-10 w-16 object-contain rounded-lg border border-app-border bg-white p-1"
                    />
                  ) : (
                    <div className="h-10 w-16 rounded-lg border border-dashed border-app-border bg-app-bg/50 flex items-center justify-center text-app-muted">
                      <ImageIcon className="w-4 h-4" />
                    </div>
                  )}
                  <div>
                    <div className="text-xs font-medium text-app-text">
                      {isTh ? "โลโก้บริษัทบนรายงาน" : "Company Header Logo"}
                    </div>
                    <div className="text-[11px] text-app-muted">
                      PNG, JPG or SVG (max 512 KB)
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => logoFileInputRef.current?.click()}
                    className="instrument-button px-3 text-xs flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {isTh ? "อัปโหลดโลโก้" : "Upload Logo"}
                  </button>
                  {companyLogoDataUrl && (
                    <button
                      onClick={() => {
                        setCompanyLogoDataUrl("");
                        setWindowItem("modscan_report_logo", "");
                      }}
                      className="instrument-button px-2.5 text-xs text-rose-600 dark:text-rose-400"
                    >
                      {isTh ? "ลบ" : "Remove"}
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* PASS / FAIL Threshold Rules */}
            <section className="instrument-panel p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-app-text">
                    {isTh ? "เกณฑ์ตรวจผ่าน PASS / FAIL" : "Expected PASS / FAIL Limits"}
                  </h2>
                  <p className="text-xs text-app-muted mt-0.5">
                    {isTh
                      ? "จุดวัดที่มีเกณฑ์จะถูกตรวจเป็น PASS/FAIL/NO DATA ส่วนจุดอื่นจะบันทึกเป็น Recorded"
                      : "Points with bounds evaluate to PASS, FAIL, or NO DATA; others log as Recorded"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleAutoSuggestRules}
                    className="instrument-button px-3 text-xs flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-app-accent" />
                    {isTh ? "สร้างเกณฑ์อัตโนมัติ" : "Auto-Suggest Limits"}
                  </button>
                  {ruleEntries.length > 0 && (
                    <button
                      onClick={() => persistExpectedRules({})}
                      className="instrument-button px-2.5 text-xs text-rose-600 dark:text-rose-400"
                    >
                      {isTh ? "ล้างทั้งหมด" : "Clear All"}
                    </button>
                  )}
                </div>
              </div>

              {/* Active Rules List */}
              {ruleEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-app-border px-4 py-5 text-center text-xs text-app-muted bg-app-bg/40">
                  {isTh
                    ? 'ยังไม่ได้กำหนดเกณฑ์ — กด "สร้างเกณฑ์อัตโนมัติ" จากค่าที่กำลังอ่านอยู่ หรือเพิ่มเกณฑ์ใหม่ด้านล่าง'
                    : 'No tolerance rules yet. Click "Auto-Suggest Limits" from live Read cards or add one below.'}
                </div>
              ) : (
                <div className="border border-app-border rounded-xl overflow-hidden max-h-72 overflow-y-auto divide-y divide-app-border">
                  {ruleEntries.map(([key, rule]) => {
                    const parsed = parseRuleKey(key);
                    const regName = registerAliases[key];
                    return (
                      <div
                        key={key}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-app-surface hover:bg-app-bg/40"
                      >
                        <div className="min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-app-text">
                              {parsed
                                ? `ID ${parsed.slaveId} · FC0${parsed.fc} · #${parsed.address}`
                                : key}
                            </span>
                            {rule.unit && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-app-bg border border-app-border text-app-muted">
                                {rule.unit}
                              </span>
                            )}
                          </div>
                          {regName && (
                            <div className="text-[11px] text-app-muted truncate max-w-[230px]">
                              {regName}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-app-muted">Min</span>
                            <input
                              type="number"
                              step="any"
                              value={rule.min ?? ""}
                              onChange={(e) =>
                                updateExpectedRuleBound(key, "min", e.target.value)
                              }
                              placeholder="−∞"
                              className="w-20 h-8 px-2 text-xs font-mono instrument-input"
                            />
                          </div>
                          <span className="text-app-muted text-xs">–</span>
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-app-muted">Max</span>
                            <input
                              type="number"
                              step="any"
                              value={rule.max ?? ""}
                              onChange={(e) =>
                                updateExpectedRuleBound(key, "max", e.target.value)
                              }
                              placeholder="+∞"
                              className="w-20 h-8 px-2 text-xs font-mono instrument-input"
                            />
                          </div>

                          <button
                            onClick={() => {
                              const next = { ...expectedRules };
                              delete next[key];
                              persistExpectedRules(next);
                            }}
                            className="p-1.5 rounded-lg text-app-muted hover:text-rose-500 hover:bg-rose-500/10"
                            aria-label={`Delete rule ${key}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add New Rule Bar */}
              <div className="rounded-xl border border-app-border bg-app-bg/50 p-3 grid grid-cols-3 sm:grid-cols-7 gap-2 items-end">
                <div>
                  <label className="text-[11px] text-app-muted block mb-1">Slave</label>
                  <input
                    type="number"
                    min={1}
                    max={247}
                    value={newRuleSlave}
                    onChange={(e) => setNewRuleSlave(Number(e.target.value))}
                    className="w-full h-8 px-2 text-xs font-mono instrument-input"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-app-muted block mb-1">FC</label>
                  <select
                    value={newRuleFc}
                    onChange={(e) => setNewRuleFc(Number(e.target.value) as 3 | 4)}
                    className="w-full h-8 px-1.5 text-xs font-mono instrument-input"
                  >
                    <option value={3}>FC03</option>
                    <option value={4}>FC04</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-app-muted block mb-1">Addr</label>
                  <input
                    type="number"
                    min={0}
                    max={65535}
                    value={newRuleAddr}
                    onChange={(e) => setNewRuleAddr(Number(e.target.value))}
                    className="w-full h-8 px-2 text-xs font-mono instrument-input"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-app-muted block mb-1">Min</label>
                  <input
                    type="number"
                    step="any"
                    value={newRuleMin}
                    onChange={(e) => setNewRuleMin(e.target.value)}
                    placeholder="210"
                    className="w-full h-8 px-2 text-xs font-mono instrument-input"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-app-muted block mb-1">Max</label>
                  <input
                    type="number"
                    step="any"
                    value={newRuleMax}
                    onChange={(e) => setNewRuleMax(e.target.value)}
                    placeholder="245"
                    className="w-full h-8 px-2 text-xs font-mono instrument-input"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-app-muted block mb-1">Unit</label>
                  <input
                    type="text"
                    value={newRuleUnit}
                    onChange={(e) => setNewRuleUnit(e.target.value)}
                    placeholder="V"
                    className="w-full h-8 px-2 text-xs instrument-input"
                  />
                </div>
                <button
                  onClick={handleAddExpectedRule}
                  className="col-span-3 sm:col-span-1 instrument-button h-8 px-2 text-xs font-medium"
                >
                  + {isTh ? "เพิ่ม" : "Add"}
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Live Report Readiness Preview & Export */}
          <aside className="lg:col-span-5 instrument-panel-strong p-5 space-y-5 lg:sticky lg:top-6">
            {/* Document Masthead Preview */}
            <div className="pb-4 border-b border-app-border flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-app-accent">
                  {companyName.trim() || "ModScan Commissioning"}
                </div>
                <h3 className="text-lg font-semibold leading-snug text-app-text break-words mt-0.5">
                  {livePreviewReport.projectName}
                </h3>
                <div className="text-xs text-app-muted mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span>
                    {isTh ? "ลูกค้า:" : "Client:"}{" "}
                    <strong className="font-medium text-app-text">
                      {customerName.trim() || "—"}
                    </strong>
                  </span>
                  <span>
                    {isTh ? "ผู้ตรวจ:" : "Engineer:"}{" "}
                    <strong className="font-medium text-app-text">
                      {engineerName.trim() || "—"}
                    </strong>
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-app-bg border border-app-border text-app-muted shrink-0">
                {documentNumber.trim() || "DRAFT"}
              </span>
            </div>

            {/* Key Commissioning Metrics */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-app-bg/70 border border-app-border px-3 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-app-muted">
                  {isTh ? "ความพร้อมใช้งาน" : "Availability"}
                </div>
                <div className="text-lg font-semibold tabular-nums text-app-text mt-0.5">
                  {livePreviewReport.availabilityPercent.toFixed(1)}%
                </div>
              </div>

              <div className="rounded-xl bg-app-bg/70 border border-app-border px-3 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-app-muted">
                  {isTh ? "อุปกรณ์" : "Devices"}
                </div>
                <div className="text-lg font-semibold tabular-nums text-app-text mt-0.5">
                  {livePreviewReport.passedCount}/{livePreviewReport.totalDevices}
                </div>
              </div>

              <div className="rounded-xl bg-app-bg/70 border border-app-border px-3 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-app-muted">
                  {isTh ? "Latency เฉลี่ย" : "Avg Latency"}
                </div>
                <div className="text-lg font-semibold tabular-nums text-app-text mt-0.5">
                  {livePreviewReport.averageLatencyMs !== null
                    ? `${livePreviewReport.averageLatencyMs}ms`
                    : "—"}
                </div>
              </div>
            </div>

            {/* P2P Verdict Breakdown */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-app-text">
                  {isTh ? "สรุปผล P2P Checkout" : "Live P2P Checkout Preview"}
                </span>
                <span className="text-app-muted tabular-nums">
                  {livePreviewReport.p2pRows.length} {isTh ? "จุดวัด" : "rows"}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg py-1.5 bg-emerald-500/10 border border-emerald-500/20">
                  <div className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {verdictSummary.passed}
                  </div>
                  <div className="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                    PASS
                  </div>
                </div>
                <div className="rounded-lg py-1.5 bg-rose-500/10 border border-rose-500/20">
                  <div className="text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-300">
                    {verdictSummary.failed}
                  </div>
                  <div className="text-[10px] font-medium text-rose-700/80 dark:text-rose-300/80">
                    FAIL
                  </div>
                </div>
                <div className="rounded-lg py-1.5 bg-amber-500/10 border border-amber-500/20">
                  <div className="text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    {verdictSummary.noData}
                  </div>
                  <div className="text-[10px] font-medium text-amber-700/80 dark:text-amber-300/80">
                    NO DATA
                  </div>
                </div>
                <div className="rounded-lg py-1.5 bg-slate-500/10 border border-slate-500/20">
                  <div className="text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {verdictSummary.recorded}
                  </div>
                  <div className="text-[10px] font-medium text-slate-600/80 dark:text-slate-300/80">
                    REC
                  </div>
                </div>
              </div>

              {livePreviewReport.p2pRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-app-border px-4 py-5 text-center text-xs text-app-muted bg-app-bg/40">
                  {isTh
                    ? "ยังไม่มีจุดวัดสำหรับออกรายงาน กรุณาเชื่อมโปรไฟล์อุปกรณ์หรือเปิดอ่านค่าที่หน้า Read Data"
                    : "No register readings yet. Assign a Device Profile or poll points in Read Data."}
                </div>
              ) : (
                <div className="rounded-xl border border-app-border divide-y divide-app-border overflow-hidden">
                  {livePreviewReport.p2pRows.slice(0, 5).map((row) => (
                    <div
                      key={`${row.slaveId}-${row.functionCode}-${row.address}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-app-surface"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-app-text truncate">
                          {row.alias}
                        </div>
                        <div className="text-[11px] font-mono text-app-muted">
                          ID {row.slaveId} · {row.modiconAddress}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-semibold text-app-text tabular-nums">
                          {row.measuredDisplay || "—"} {row.unit}
                        </div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0 rounded text-[10px] font-semibold border ${getVerdictBadgeClass(row.verdict)}`}
                        >
                          {getVerdictLabel(row.verdict)}
                        </span>
                      </div>
                    </div>
                  ))}
                  {livePreviewReport.p2pRows.length > 5 && (
                    <div className="px-3 py-1.5 text-center text-[11px] text-app-muted bg-app-bg/50">
                      + {livePreviewReport.p2pRows.length - 5}{" "}
                      {isTh ? "รายการเพิ่มเติมในไฟล์รายงานฉบับเต็ม" : "more rows in full export"}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Export Action Stack */}
            <div className="pt-2 border-t border-app-border space-y-2.5">
              <button
                onClick={handleExportCommissioningXlsx}
                disabled={isGeneratingReport}
                className="w-full instrument-button-primary h-10 flex items-center justify-center gap-2 text-sm font-medium disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {isGeneratingReport
                  ? t("common_loading")
                  : isTh
                    ? "ส่งออก Excel รายงานส่งมอบ (.xlsx)"
                    : "Export P2P Workbook (.xlsx)"}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleExportCommissioningHtml(true)}
                  disabled={isGeneratingReport}
                  className="flex-1 min-w-[110px] instrument-button text-xs flex items-center justify-center gap-1.5 whitespace-nowrap px-3 disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  {isTh ? "พิมพ์ / PDF" : "Print / PDF"}
                </button>
                <button
                  onClick={() => handleExportCommissioningHtml(false)}
                  disabled={isGeneratingReport}
                  className="flex-1 instrument-button text-xs flex items-center justify-center gap-1.5 whitespace-nowrap px-3 disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  HTML
                </button>
                <button
                  onClick={handleExportCommissioningCsv}
                  disabled={isGeneratingReport}
                  className="flex-1 instrument-button text-xs flex items-center justify-center gap-1.5 whitespace-nowrap px-3 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  CSV
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
