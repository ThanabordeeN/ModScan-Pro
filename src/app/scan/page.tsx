"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Loader2,
  CheckCircle2,
  XCircle,
  Plus,
  Minus,
  Download,
  History,
  Trash2,
  ArrowRight,
  Layers,
} from "lucide-react";
import ConnectionSettings from "@/components/ConnectionSettings";
import ProfileSelect from "@/components/ProfileSelect";
import { useModbus } from "@/context/ModbusContext";
import { useLanguage } from "@/context/LanguageContext";
import { useProject } from "@/context/ProjectContext";
import { getWindowItem, setWindowItem } from "@/lib/window-storage";
import type { DashboardCard } from "@/types/dashboard";
import {
  getAllAvailableProfiles,
  getDeviceProfileById,
  mergeProfileIntoWorkspace,
  removeProfileFromWorkspace,
  getSlaveProfileBindings,
  setSlaveProfileBinding,
  clearSlaveProfileBinding,
} from "@/lib/device-profiles";

export default function ScanPage() {
  const router = useRouter();
  const {
    isConnectionReady,
    scannedDevices,
    scanStartAddr,
    setScanStartAddr,
    scanEndAddr,
    setScanEndAddr,
    scanTimeout,
    setScanTimeout,
    isScanning,
    scanProgress,
    scanError,
    scannedCount,
    hasScanned,
    startScan,
    cancelScan,
    scanDiff,
    scanHistory,
    exportScanHistoryCSV,
    clearScanHistory,
    selectedSlaveId,
    setSelectedSlaveId,
    readRanges,
    setReadRanges,
  } = useModbus();
  const { t, language } = useLanguage();
  const { deviceAliases, setAlias, registerAliases, setRegisterAliases } = useProject();

  const availableProfiles = useMemo(() => getAllAvailableProfiles(), []);
  const [slaveBindings, setSlaveBindings] = useState<Record<number, string>>(() =>
    getSlaveProfileBindings(),
  );
  const [batchProfileId, setBatchProfileId] = useState<string>("");
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  const readStoredCards = (): DashboardCard[] => {
    if (typeof window === "undefined") return [];
    const saved = getWindowItem("dashboard_cards");
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const applyProfileToSlave = (slaveId: number, profileId: string) => {
    if (!profileId) {
      const cleaned = removeProfileFromWorkspace(slaveId, {
        readRanges,
        dashboardCards: readStoredCards(),
      });
      setReadRanges(cleaned.readRanges);
      if (typeof window !== "undefined") {
        setWindowItem("dashboard_cards", JSON.stringify(cleaned.dashboardCards));
      }
      setSlaveBindings(clearSlaveProfileBinding(slaveId));
      setProfileFeedback(
        language === "th"
          ? `ยกเลิกโปรไฟล์ของ ID ${slaveId} แล้ว (ยังเก็บค่าที่ตั้งเองไว้)`
          : `Cleared profile for Slave ID ${slaveId} (manual configuration preserved)`,
      );
      return;
    }

    const profile = getDeviceProfileById(profileId);
    if (!profile) return;

    const existingAlias = deviceAliases.find((d) => d.slaveId === slaveId)?.alias;
    const merged = mergeProfileIntoWorkspace(profile, slaveId, {
      readRanges,
      dashboardCards: readStoredCards(),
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
    setSlaveBindings(setSlaveProfileBinding(slaveId, profile.id));
    setSelectedSlaveId(slaveId);
    setProfileFeedback(
      language === "th"
        ? `ตั้งค่า ${profile.manufacturer} ${profile.model} ให้ ID ${slaveId} แล้ว (${profile.registers.length} registers พร้อมอ่านบน Read Data)`
        : `Applied ${profile.manufacturer} ${profile.model} to Slave ID ${slaveId} (${profile.registers.length} calibrated registers ready on Read Data)`,
    );
  };

  const handleBatchApplyToOnline = () => {
    if (scannedDevices.length === 0) return;

    if (!batchProfileId) {
      let workingRanges = [...readRanges];
      let workingCards = readStoredCards();
      let nextBindings = { ...slaveBindings };
      for (const dev of scannedDevices) {
        const cleaned = removeProfileFromWorkspace(dev.address, {
          readRanges: workingRanges,
          dashboardCards: workingCards,
        });
        workingRanges = cleaned.readRanges;
        workingCards = cleaned.dashboardCards;
        nextBindings = clearSlaveProfileBinding(dev.address);
      }
      setReadRanges(workingRanges);
      if (typeof window !== "undefined") {
        setWindowItem("dashboard_cards", JSON.stringify(workingCards));
      }
      setSlaveBindings(nextBindings);
      setProfileFeedback(
        language === "th"
          ? `ล้างโปรไฟล์ทั้งหมดจาก ${scannedDevices.length} อุปกรณ์ที่ออนไลน์แล้ว`
          : `Cleared profiles across ${scannedDevices.length} online devices`,
      );
      return;
    }

    const profile = getDeviceProfileById(batchProfileId);
    if (!profile) return;

    let workingRanges = [...readRanges];
    let workingCards = readStoredCards();
    let workingRegAliases = { ...registerAliases };
    let nextBindings = { ...slaveBindings };

    for (const dev of scannedDevices) {
      const existingAlias = deviceAliases.find((d) => d.slaveId === dev.address)?.alias;
      const merged = mergeProfileIntoWorkspace(profile, dev.address, {
        readRanges: workingRanges,
        dashboardCards: workingCards,
        registerAliases: workingRegAliases,
        existingAlias,
      });
      setAlias(
        merged.deviceAlias.slaveId,
        merged.deviceAlias.alias,
        merged.deviceAlias.description,
        merged.deviceAlias.remark,
      );
      workingRanges = merged.readRanges;
      workingCards = merged.dashboardCards;
      workingRegAliases = merged.registerAliases;
      nextBindings = setSlaveProfileBinding(dev.address, profile.id);
    }

    setReadRanges(workingRanges);
    setRegisterAliases(workingRegAliases);
    if (typeof window !== "undefined") {
      setWindowItem("dashboard_cards", JSON.stringify(workingCards));
    }
    setSlaveBindings(nextBindings);
    setProfileFeedback(
      language === "th"
        ? `ตั้งค่า ${profile.manufacturer} ${profile.model} ให้ทั้ง ${scannedDevices.length} อุปกรณ์ที่ออนไลน์แล้ว`
        : `Applied ${profile.manufacturer} ${profile.model} to all ${scannedDevices.length} online devices`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-semibold text-app-text">
          {t("scan_title")}
        </h1>
        <p className="text-sm text-app-muted mt-0.5">{t("scan_subtitle")}</p>
      </div>

      {/* Connection Settings */}
      <ConnectionSettings disabled={isScanning} />

      {/* Scan Settings */}
      <div className="instrument-panel p-6">
        <h2 className="text-lg font-semibold text-app-text mb-4">
          {t("scan_range_settings")}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div>
            <label className="instrument-label mb-2">
              {t("scan_start_address")}
            </label>
            <input
              type="number"
              min={1}
              max={247}
              value={scanStartAddr}
              onChange={(e) =>
                setScanStartAddr(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-full instrument-input"
              disabled={isScanning}
            />
          </div>

          <div>
            <label className="instrument-label mb-2">
              {t("scan_end_address")}
            </label>
            <input
              type="number"
              min={1}
              max={247}
              value={scanEndAddr}
              onChange={(e) =>
                setScanEndAddr(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-full instrument-input"
              disabled={isScanning}
            />
          </div>

          <div>
            <label className="instrument-label mb-2">{t("scan_timeout")}</label>
            <input
              type="number"
              min={100}
              max={5000}
              step={100}
              value={scanTimeout}
              onChange={(e) =>
                setScanTimeout(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-full instrument-input"
              disabled={isScanning}
            />
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => startScan()}
            disabled={isScanning || !isConnectionReady}
            className="flex-1 instrument-button-primary flex items-center justify-center gap-2"
          >
            {isScanning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("scan_scanning")} {scanProgress}%
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                {t("scan_start_btn")}
              </>
            )}
          </button>
          {isScanning && (
            <button
              onClick={cancelScan}
              className="px-6 instrument-button bg-red-600 hover:bg-red-700 text-white border-transparent flex items-center justify-center gap-2"
            >
              <XCircle className="w-5 h-5" />
              {t("scan_cancel_btn")}
            </button>
          )}
        </div>

        {isScanning && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
              <span>Progress</span>
              <span>{scanProgress}%</span>
            </div>
            <div className="h-2 bg-slate-200 dark:bg-slate-700 rounded-instrument-full overflow-hidden">
              <div
                className="h-full bg-slate-900 transition-all duration-300 ease-out"
                style={{ width: `${scanProgress}%` }}
              />
            </div>
          </div>
        )}

        {scanError && (
          <div className="mt-4 p-4 instrument-input bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 flex items-center gap-2">
            <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
            <span className="text-red-600 dark:text-red-400">{scanError}</span>
          </div>
        )}
      </div>

      {/* Results — show during scan for real-time and after scan */}
      {hasScanned &&
        (() => {
          // Build merged list: current devices + removed devices from diff
          const removedDevices = scanDiff?.removed || [];
          const addedAddrs = new Set(
            scanDiff?.added.map((d) => d.address) || [],
          );
          const removedAddrs = new Set(removedDevices.map((d) => d.address));
          const allDevices = [...scannedDevices, ...removedDevices].sort(
            (a, b) => a.address - b.address,
          );

          return (
            <div className="instrument-panel p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-app-text">
                  {t("scan_results")}
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    {t("scan_found_count")
                      .replace("{found}", scannedDevices.length.toString())
                      .replace("{scanned}", scannedCount.toString())}
                  </span>
                  {!isScanning &&
                    scanDiff &&
                    (scanDiff.added.length > 0 ||
                      scanDiff.removed.length > 0) && (
                      <div className="flex items-center gap-1.5 ml-2">
                        {scanDiff.added.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-instrument-full instrument-accent dark:instrument-accent/30 instrument-accent dark:instrument-accent text-xs font-bold">
                            <Plus className="w-3 h-3" />+{scanDiff.added.length}
                          </span>
                        )}
                        {scanDiff.removed.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-instrument-full bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-xs font-bold">
                            <Minus className="w-3 h-3" />-
                            {scanDiff.removed.length}
                          </span>
                        )}
                      </div>
                    )}
                </div>
              </div>

              {allDevices.length === 0 && !isScanning ? (
                <div className="p-8 instrument-input bg-app-surface border border-app-border text-center">
                  <XCircle className="w-12 h-12 text-app-muted mx-auto mb-3" />
                  <p className="text-app-muted">{t("scan_no_devices")}</p>
                </div>
              ) : (
                allDevices.length > 0 && (
                  <div className="space-y-3">
                    {scannedDevices.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-instrument border border-app-border bg-[var(--surface-2)]">
                        <div className="flex items-center gap-2 text-xs font-medium text-app-text">
                          <Layers className="w-4 h-4 text-instrument-accent shrink-0" />
                          <span>
                            {language === "th"
                              ? "กำหนด Profile ด่วนให้ทุก ID ที่พบ:"
                              : "Quick-assign profile to all online IDs:"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                          <ProfileSelect
                            profiles={availableProfiles}
                            value={batchProfileId}
                            onChange={setBatchProfileId}
                            compact
                            className="min-w-[240px] max-w-xs flex-1"
                            placeholder={
                              language === "th"
                                ? "— ไม่เลือกโปรไฟล์ (ล้างที่ผูกไว้) —"
                                : "— No profile (clear bindings) —"
                            }
                            emptyLabel={
                              language === "th"
                                ? "— ไม่เลือกโปรไฟล์ (ล้างทั้งหมด) —"
                                : "— No profile (clear bindings) —"
                            }
                            searchPlaceholder={
                              language === "th"
                                ? "พิมพ์ค้นหา เช่น SDM630, Huawei, XY-MD02…"
                                : "Search SDM630, Huawei, XY-MD02…"
                            }
                            ariaLabel="Quick-assign profile"
                          />
                          <button
                            type="button"
                            onClick={handleBatchApplyToOnline}
                            className={
                              batchProfileId
                                ? "instrument-button-primary text-xs px-3 py-1.5 whitespace-nowrap"
                                : "instrument-button text-xs px-3 py-1.5 whitespace-nowrap"
                            }
                          >
                            {batchProfileId
                              ? language === "th"
                                ? `ใช้กับทั้งหมด (${scannedDevices.length})`
                                : `Apply All (${scannedDevices.length})`
                              : language === "th"
                                ? `ล้างทั้งหมด (${scannedDevices.length})`
                                : `Clear All (${scannedDevices.length})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => router.push("/read")}
                            className="instrument-button text-xs px-3 py-1.5 flex items-center gap-1 whitespace-nowrap"
                          >
                            {language === "th" ? "ไปหน้า Read Data" : "Open Read Data"}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {profileFeedback && (
                      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-instrument border border-instrument-ok/30 bg-instrument-ok/10 text-xs text-instrument-ok font-medium">
                        <span>{profileFeedback}</span>
                        <button
                          type="button"
                          onClick={() => router.push("/read")}
                          className="underline font-semibold flex items-center gap-1 shrink-0"
                        >
                          {language === "th" ? "อ่านค่าเลย" : "Read Now"}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    <div className="overflow-x-auto rounded-instrument border border-app-border bg-app-surface">
                      <table className="instrument-table">
                        <thead>
                          <tr>
                            {scanDiff && (
                              <th className="w-10">{t("scan_diff_title")}</th>
                            )}
                            <th>{t("scan_header_address")}</th>
                            <th>{language === "th" ? "โปรไฟล์อุปกรณ์" : "Device Profile"}</th>
                            <th>{t("scan_header_response")}</th>
                            <th>{t("scan_header_status")}</th>
                            <th>{t("scan_header_register")}</th>
                            <th className="w-24 text-right"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {allDevices.map((device) => {
                            const isAdded = addedAddrs.has(device.address);
                            const isRemoved = removedAddrs.has(device.address);
                            const boundProfileId = slaveBindings[device.address] || "";

                            const isSelected =
                              !isRemoved && selectedSlaveId === device.address;
                            const rowBg = isSelected
                              ? "bg-instrument-accent/10 hover:bg-instrument-accent/15"
                              : isAdded
                              ? "bg-instrument-ok/10 hover:bg-instrument-ok/20"
                              : isRemoved
                                ? "bg-instrument-danger/10 hover:bg-instrument-danger/20 opacity-60"
                                : "bg-app-surface hover:bg-app-muted/10";

                            return (
                              <tr
                                key={device.address}
                                className={`${rowBg} ${isRemoved ? "" : "cursor-pointer"}`}
                                onClick={() => {
                                  if (!isRemoved) setSelectedSlaveId(device.address);
                                }}
                              >
                                {scanDiff && (
                                  <td className="text-center">
                                    {isAdded && (
                                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-instrument bg-instrument-ok text-white text-xs font-bold">
                                        +
                                      </span>
                                    )}
                                    {isRemoved && (
                                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-instrument bg-instrument-danger text-white text-xs font-bold">
                                        −
                                      </span>
                                    )}
                                  </td>
                                )}
                                <td className="flex items-center gap-2.5">
                                  <span
                                    data-kind="address"
                                    className={`inline-flex items-center px-2.5 py-1 instrument-input font-bold min-w-[3.2rem] justify-center ${
                                      isSelected
                                        ? "bg-instrument-accent text-white"
                                        : isAdded
                                        ? "bg-instrument-ok/20 text-instrument-ok"
                                        : isRemoved
                                          ? "bg-instrument-danger/20 text-instrument-danger line-through"
                                          : "bg-app-muted/10 text-app-text"
                                    }`}
                                  >
                                    {device.address}
                                  </span>
                                  {!isRemoved && (
                                    <input
                                      type="text"
                                      onClick={(e) => e.stopPropagation()}
                                      value={
                                        deviceAliases.find(
                                          (d) => d.slaveId === device.address,
                                        )?.alias || ""
                                      }
                                      onChange={(e) => {
                                        const existing = deviceAliases.find(
                                          (d) => d.slaveId === device.address,
                                        );
                                        setAlias(
                                          device.address,
                                          e.target.value,
                                          existing?.description,
                                          existing?.remark,
                                        );
                                      }}
                                      placeholder={t("project_alias") + "..."}
                                      className="instrument-input flex-1 min-w-[130px] max-w-[200px]"
                                    />
                                  )}
                                  {isRemoved &&
                                    deviceAliases.find(
                                      (d) => d.slaveId === device.address,
                                    )?.alias && (
                                      <span className="text-instrument-danger text-sm line-through">
                                        {
                                          deviceAliases.find(
                                            (d) => d.slaveId === device.address,
                                          )?.alias
                                        }
                                      </span>
                                    )}
                                </td>
                                <td onClick={(e) => e.stopPropagation()}>
                                  {!isRemoved ? (
                                    <ProfileSelect
                                      profiles={availableProfiles}
                                      value={boundProfileId}
                                      onChange={(nextId) =>
                                        applyProfileToSlave(device.address, nextId)
                                      }
                                      compact
                                      className="min-w-[210px] max-w-[260px]"
                                      placeholder={
                                        language === "th"
                                          ? "— ไม่ใช้โปรไฟล์ (ตั้งค่าเอง) —"
                                          : "— No profile (manual) —"
                                      }
                                      emptyLabel={
                                        language === "th"
                                          ? "— ไม่ใช้โปรไฟล์ (ตั้งค่าเอง) —"
                                          : "— No profile (manual / clear) —"
                                      }
                                      searchPlaceholder={
                                        language === "th"
                                          ? "พิมพ์ค้นหารุ่นอุปกรณ์…"
                                          : "Type to search device profile…"
                                      }
                                      ariaLabel={`Profile for Slave ID ${device.address}`}
                                    />
                                  ) : (
                                    <span className="text-xs text-app-muted">—</span>
                                  )}
                                </td>
                                <td
                                  data-kind="value"
                                  className={
                                    isRemoved
                                      ? "text-instrument-danger line-through"
                                      : "text-app-text"
                                  }
                                >
                                  {device.responseTime}ms
                                </td>
                                <td>
                                  {isRemoved ? (
                                    <span className="inline-flex items-center gap-1.5 text-instrument-danger">
                                      <XCircle className="w-4 h-4" />
                                      {t("scan_diff_removed")}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 text-instrument-ok">
                                      <CheckCircle2 className="w-4 h-4" />
                                      {t("scan_status_online")}
                                    </span>
                                  )}
                                </td>
                                <td
                                  data-kind="value"
                                  className={
                                    isRemoved
                                      ? "text-instrument-danger line-through"
                                      : "text-app-text"
                                  }
                                >
                                  {device.holdingRegisters?.[0] ?? "-"}
                                </td>
                                <td
                                  className="text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {!isRemoved && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedSlaveId(device.address);
                                        router.push("/read");
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-instrument-sm border border-app-border text-xs font-medium text-app-text hover:border-instrument-accent hover:text-instrument-accent transition-colors whitespace-nowrap"
                                    >
                                      {language === "th" ? "อ่านค่า" : "Read"}
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              )}
            </div>
          );
        })()}

      {/* Scan History Panel */}
      {scanHistory.length > 0 && !isScanning && (
        <div className="instrument-panel p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-app-muted" />
              <h2 className="text-lg font-semibold text-app-text">
                {t("scan_history_title")}
              </h2>
              <span className="text-sm text-app-muted">
                ({scanHistory.length})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={exportScanHistoryCSV}
                className="instrument-button-primary inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                {t("scan_history_export_csv")}
              </button>
              <button
                onClick={clearScanHistory}
                className="instrument-button inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                {t("scan_history_clear")}
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {scanHistory.map((entry, idx) => (
              <div
                key={entry.id}
                className="flex items-center justify-between px-4 py-2.5 instrument-input bg-app-surface border border-app-border text-sm"
              >
                <span className="text-app-text">
                  {t("scan_history_entry")
                    .replace("{n}", String(scanHistory.length - idx))
                    .replace("{time}", entry.timestamp.toLocaleTimeString())
                    .replace("{found}", String(entry.devices.length))
                    .replace("{start}", String(entry.startAddr))
                    .replace("{end}", String(entry.endAddr))}
                </span>
                <span className="text-app-muted text-xs">
                  {entry.scannedCount} addr
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
