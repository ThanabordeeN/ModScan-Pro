"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Radar,
  Settings,
  Globe,
  Menu,
  X,
  FolderOpen,
  LayoutGrid,
  Network,
  AppWindow,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  FlaskConical,
  Heart,
  MessageCircle,
  Activity,
} from "lucide-react";
import DownloadPopup from "./DownloadPopup";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { useModbus } from "@/context/ModbusContext";
import { windowAPI, isElectron, updateAPI } from "@/lib/electron-api";

export default function Navigation() {
  const pathname = usePathname();
  const { t, language, toggleLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { demoMode, toggleDemoMode } = useModbus();
  const [collapsed, setCollapsed] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  const navItems = [
    { href: "/scan", label: t("nav_scan"), icon: Radar },
    { href: "/read", label: t("nav_read"), icon: LayoutGrid },
    { href: "/topology", label: t("nav_topology"), icon: Network },
    { href: "/change-address", label: t("nav_change_id"), icon: Settings },
    { href: "/projects", label: t("nav_projects"), icon: FolderOpen },
    { href: "/remote", label: t("nav_remote"), icon: Globe },
    { href: "/diagnostics", label: t("nav_diagnostics"), icon: Activity },
  ];

  return (
    <>
      {/* Mobile overlay */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-50 bg-app-surface/90 backdrop-blur-md border-b border-app-border px-4 h-14 flex items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2 hover:opacity-80 transition-opacity"
        >
          <img src="/logo.png" alt="ModScan Pro" className="w-7 h-7" />
          <div className="flex flex-col">
            <span className="text-sm font-bold text-app-text leading-none">
              ModScan Pro
            </span>
            <span className="text-[10px] text-instrument-accent font-semibold uppercase">
              Community
            </span>
          </div>
        </Link>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-2 rounded-instrument-sm text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {collapsed ? <Menu className="w-5 h-5" /> : <X className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {!collapsed && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/20"
          onClick={() => setCollapsed(true)}
        >
          <div
            className="absolute left-0 top-14 bottom-0 w-64 bg-app-surface border-r border-app-border shadow-panel p-4 flex flex-col gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setCollapsed(true)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-instrument-sm text-sm font-medium transition-all ${
                    isActive
                      ? "bg-app-text text-app-surface shadow-md"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <button
              onClick={toggleDemoMode}
              className={`mt-3 w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-instrument-sm text-sm font-medium transition-all ${
                demoMode
                  ? "bg-instrument-accent text-white shadow-md"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50"
              }`}
            >
              <span className="flex items-center gap-3">
                <FlaskConical className="w-4 h-4 flex-shrink-0" />
                Demo
              </span>
              <span
                className={`h-4 w-7 rounded-instrument-full p-0.5 transition-colors ${
                  demoMode ? "bg-white/30" : "bg-slate-200 dark:bg-slate-700"
                }`}
              >
                <span
                  className={`block h-3 w-3 rounded-instrument-full bg-white transition-transform ${
                    demoMode ? "translate-x-3" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      )}

      <DownloadPopup
        isOpen={supportOpen}
        onClose={() => setSupportOpen(false)}
        lang={language}
      />

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col h-screen sticky top-0 border-r border-app-border bg-app-surface/85 backdrop-blur-xl transition-all duration-200 ${collapsed ? "w-16" : "w-60"}`}
      >
        {/* Logo */}
        <div className="px-4 py-3.5 border-b border-app-border">
          <Link
            href="/"
            className={`flex items-center gap-2.5 hover:opacity-80 transition-opacity ${collapsed ? "justify-center" : ""}`}
          >
            <img
              src="/logo.png"
              alt="ModScan"
              className="w-7 h-7 flex-shrink-0 rounded-md"
            />
            {!collapsed && (
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-app-text leading-tight tracking-tight">
                  ModScan
                </span>
                <span className="text-[10px] text-app-muted font-medium">
                  Community Edition
                </span>
              </div>
            )}
          </Link>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 p-2.5 flex flex-col gap-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-instrument-sm text-[13px] font-medium transition-colors ${
                  isActive
                    ? "bg-instrument-accent/12 text-instrument-accent"
                    : "text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5"
                } ${collapsed ? "justify-center" : ""}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Actions */}
        <div className="p-2.5 border-t border-app-border space-y-2">
          <button
            onClick={toggleDemoMode}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-instrument-sm transition-colors text-xs font-medium ${
              demoMode
                ? "bg-instrument-accent/12 text-instrument-accent"
                : "text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5"
            } ${collapsed ? "justify-center" : ""}`}
            title={demoMode ? "Hide Demo Devices" : "Show Demo Devices"}
          >
            <span className="flex items-center gap-2.5">
              <FlaskConical className="w-3.5 h-3.5 flex-shrink-0" />
              {!collapsed && <span>Demo Mode</span>}
            </span>
            {!collapsed && (
              <span
                className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                  demoMode ? "bg-instrument-accent" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <span
                  className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                    demoMode ? "translate-x-3" : "translate-x-0"
                  }`}
                />
              </span>
            )}
          </button>

          {/* Compact utility row */}
          <div className={`grid ${collapsed ? "grid-cols-1 gap-1" : "grid-cols-4 gap-1"}`}>
            <button
              onClick={toggleTheme}
              className="flex items-center justify-center p-2 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors"
              title={theme === "light" ? "Dark Mode" : "Light Mode"}
            >
              {theme === "light" ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <Sun className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              onClick={toggleLanguage}
              className="flex items-center justify-center p-2 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors text-[11px] font-mono uppercase font-semibold"
              title="Switch Language"
            >
              {language}
            </button>
            {isElectron() ? (
              <>
                <button
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('modscan:update-manual-check'));
                    updateAPI.check();
                  }}
                  className="flex items-center justify-center p-2 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors"
                  title="Check for Updates"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => windowAPI.openNew()}
                  className="flex items-center justify-center p-2 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors"
                  title={t("nav_new_window")}
                >
                  <AppWindow className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setSupportOpen(true)}
                  className="flex items-center justify-center p-2 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors"
                  title="Support"
                >
                  <Heart className="w-3.5 h-3.5" />
                </button>
                <a
                  href="https://discord.gg/kBD4uD2XtH"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center p-2 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors"
                  title="Discord"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                </a>
              </>
            )}
          </div>

          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between"} pt-1 border-t border-app-border`}>
            {!collapsed && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setSupportOpen(true)}
                  className="px-2 py-1 rounded-instrument-sm text-[11px] text-app-muted hover:text-app-text hover:bg-slate-500/8 transition-colors"
                >
                  Support
                </button>
                <a
                  href="https://discord.gg/kBD4uD2XtH"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-1 rounded-instrument-sm text-[11px] text-app-muted hover:text-app-text hover:bg-slate-500/8 transition-colors"
                >
                  Discord
                </a>
              </div>
            )}
            <button
              onClick={() => setCollapsed(!collapsed)}
              className="p-1.5 rounded-instrument-sm text-app-muted hover:text-app-text hover:bg-slate-500/8 dark:hover:bg-white/5 transition-colors"
              title={collapsed ? "Expand" : "Collapse"}
            >
              {collapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
