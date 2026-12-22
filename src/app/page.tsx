"use client";

import Link from "next/link";
import {
  Search,
  Globe,
  Settings,
  ArrowRight,
  PenLine,
  Network,
  Activity,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

export default function Home() {
  const { t } = useLanguage();
  const features = [
    {
      href: "/read",
      icon: Globe,
      title: "Unified Dashboard",
      description:
        "Sequential multi-device polling, decoding, custom scaling, and live trend plots.",
    },
    {
      href: "/scan",
      icon: Search,
      title: t("nav_scan"),
      description: t("home_scan_desc"),
    },
    {
      href: "/topology",
      icon: Network,
      title: t("nav_topology"),
      description:
        "Visual map of discovered RS-485 and TCP nodes with response latency.",
    },
    {
      href: "/change-address",
      icon: Settings,
      title: t("nav_change_id"),
      description: t("home_change_id_desc"),
    },
    {
      href: "/remote",
      icon: PenLine,
      title: t("nav_remote"),
      description:
        "Password-protected remote sessions through Cloudflare Quick Tunnel.",
    },
    {
      href: "/diagnostics",
      icon: Activity,
      title: t("nav_diagnostics"),
      description:
        "Error logs, write audit trail, session snapshots, and diagnostic export.",
    },
  ];

  const releaseNotes = [
    {
      title: t("whats_new_diag_title"),
      desc: t("whats_new_diag_desc"),
    },
    {
      title: t("whats_new_float_title"),
      desc: t("whats_new_float_desc"),
    },
    {
      title: t("whats_new_exception_title"),
      desc: t("whats_new_exception_desc"),
    },
    {
      title: t("whats_new_sponsor_title"),
      desc: t("whats_new_sponsor_desc"),
    },
  ];

  return (
    <div className="py-6 space-y-10 max-w-4xl mx-auto">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-app-border">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl instrument-panel flex items-center justify-center p-2.5 shrink-0">
            <img src="/logo.png" alt="ModScan" className="w-full h-full object-contain" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-app-text">
                {t("home_title")}
              </h1>
              <span className="px-2 py-0.5 rounded-instrument-full text-[11px] font-mono font-medium bg-instrument-accent/10 text-instrument-accent">
                v1.4.1
              </span>
            </div>
            <p className="text-sm text-app-muted mt-1">
              Modbus RTU & TCP diagnostics, polling, and commissioning workspace.
            </p>
          </div>
        </div>
        <div className="text-xs text-app-muted flex items-center gap-2 shrink-0">
          <span>NounX Lab</span>
          <span>·</span>
          <a
            href="https://modscan.nounxlab.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-app-text transition-colors"
          >
            modscan.nounxlab.com
          </a>
        </div>
      </header>

      {/* Workspace Grid */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {features.map((feature) => {
          const Icon = feature.icon;
          return (
            <Link
              key={feature.href}
              href={feature.href}
              className="group p-5 instrument-panel hover:border-instrument-accent/40 hover:shadow-panel transition-all duration-150 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-instrument-sm bg-slate-500/8 dark:bg-white/5 flex items-center justify-center text-app-text group-hover:text-instrument-accent group-hover:bg-instrument-accent/10 transition-colors">
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowRight className="w-4 h-4 text-app-muted opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-app-text mb-1 tracking-tight">
                  {feature.title}
                </h2>
                <p className="text-[13px] text-app-muted leading-relaxed">
                  {feature.description}
                </p>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Release Notes */}
      <section className="instrument-panel overflow-hidden">
        <div className="instrument-header">
          <span className="text-xs font-semibold text-app-text tracking-tight">
            {t("whats_new_title")}
          </span>
          <span className="text-[11px] font-mono text-app-muted">v1.4.1</span>
        </div>
        <div className="divide-y divide-app-border">
          {releaseNotes.map((item) => (
            <div key={item.title} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
              <span className="text-sm font-medium text-app-text sm:w-56 shrink-0">
                {item.title}
              </span>
              <span className="text-[13px] text-app-muted leading-relaxed">
                {item.desc}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
