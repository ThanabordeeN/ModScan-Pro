"use client";

import { useState, useEffect } from "react";
import {
  Lock,
  Power,
  Copy,
  Check,
  ExternalLink,
  ShieldAlert,
  Globe,
  Bot,
  KeyRound,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { tunnelAPI, automationAPI, isElectron } from "@/lib/electron-api";

export default function RemotePage() {
  const { t, language } = useLanguage();
  const isTh = language === "th";

  const [isActive, setIsActive] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const [publicIP, setPublicIP] = useState<string | null>(null);

  // MCP Server & API Key state
  const [authConfig, setAuthConfig] = useState<{
    authRequired: boolean;
    envLocked: boolean;
    apiKey: string | null;
    maskedKey: string | null;
    port: number;
    mcpUrl: string;
  }>({
    authRequired: false,
    envLocked: false,
    apiKey: null,
    maskedKey: null,
    port: 3456,
    mcpUrl: "http://127.0.0.1:3456/mcp",
  });
  const [showKey, setShowKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [mcpTab, setMcpTab] = useState<"http" | "stdio">("http");
  const [copiedConfig, setCopiedConfig] = useState(false);

  useEffect(() => {
    checkStatus();
    checkPublicIP();
    if (isElectron()) {
      automationAPI.getAuthConfig().then(setAuthConfig).catch(() => {});
    }
    const interval = setInterval(checkStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  const checkPublicIP = async () => {
    try {
      const res = await fetch("https://api.ipify.org?format=json");
      const data = await res.json();
      setPublicIP(data.ip);
    } catch {
      // Silently fail if public IP cannot be fetched
    }
  };

  const checkStatus = async () => {
    try {
      const data = await tunnelAPI.status();
      setIsActive(data.isActive);
      setUrl(data.url);
    } catch {
      console.error("Failed to check status");
    }
  };

  // ... (toggleTunnel and copyToClipboard function remain same)

  const toggleTunnel = async () => {
    setLoading(true);
    setError("");

    try {
      if (isActive) {
        // Stop
        await tunnelAPI.control("stop");
        setIsActive(false);
        setUrl(null);
        setPassword("");
      } else {
        // StarttoggleTunnel
        if (!password) {
          setError("Password is required");
          setLoading(false);
          return;
        }

        const data = await tunnelAPI.control("start", password);

        if (data.success && data.url) {
          setIsActive(true);
          setUrl(data.url);
        } else {
          setError(data.error || "Failed to start tunnel");
        }
      }
    } catch {
      setError("Connection failed");
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (url) {
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };
  const copyIP = () => {
    if (publicIP) {
      navigator.clipboard.writeText(publicIP);
    }
  };

  const handleGenerateKey = async () => {
    const next = await automationAPI.generateApiKey();
    setAuthConfig(next);
    setShowKey(true);
  };

  const handleClearKey = async () => {
    const next = await automationAPI.clearApiKey();
    setAuthConfig(next);
    setShowKey(false);
  };

  const effectiveKeyPlaceholder = authConfig.envLocked
    ? "<MODSCAN_API_TOKEN>"
    : authConfig.apiKey || "";

  const httpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        modscan: {
          url: authConfig.mcpUrl,
          ...(authConfig.authRequired
            ? {
                headers: {
                  Authorization: `Bearer ${effectiveKeyPlaceholder}`,
                },
              }
            : {}),
        },
      },
    },
    null,
    2,
  );

  const stdioConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        modscan: {
          command: "npx",
          args: ["-y", "modscan-mcp"],
          ...(authConfig.authRequired
            ? {
                env: {
                  MODSCAN_URL: `http://127.0.0.1:${authConfig.port}`,
                  MODSCAN_API_KEY: effectiveKeyPlaceholder,
                },
              }
            : {}),
        },
      },
    },
    null,
    2,
  );

  const activeSnippet = mcpTab === "http" ? httpConfigSnippet : stdioConfigSnippet;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2 instrument-panel bg-instrument-accent/5 border-instrument-accent/20 text-instrument-accent flex items-center justify-center">
          <Globe className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-app-text">
            {t("nav_remote")}
          </h1>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-sm text-app-muted">
              Securely access your Modbus network remotely
            </p>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800">
              Powered by Cloudflare Tunnel
            </span>
          </div>
        </div>
      </div>

      {publicIP && (
        <div className="bg-amber-50 dark:instrument-accent/20 border border-amber-200 dark:border-amber-800 instrument-panel p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 instrument-accent dark:instrument-accent flex-shrink-0 mt-0.5" />
          <div className="text-sm text-slate-700 dark:text-slate-300">
            <p className="font-bold text-slate-900 dark:text-slate-100 mb-1">
              First Time Access Code
            </p>
            <p className="mb-2">
              If asked for a &quot;Tunnel Password&quot; when opening the link,
              enter this Public IP:
            </p>
            <div className="flex items-center gap-2">
              <code className="px-2 py-1 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 rounded-instrument font-mono font-bold text-amber-700 dark:instrument-accent">
                {publicIP}
              </code>
              <button
                onClick={copyIP}
                className="instrument-accent dark:instrument-accent hover:text-amber-800 dark:hover:text-amber-300 underline text-xs"
              >
                Copy IP
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="instrument-panel overflow-hidden">
        {/* ... (Rest of the UI) */}
        <div className="p-6">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div
                className={`w-3 h-3 rounded-instrument-full ${isActive ? "instrument-accent animate-pulse" : "bg-slate-300 dark:bg-slate-600"}`}
              />
              <span
                className={`font-medium ${isActive ? "instrument-accent dark:instrument-accent" : "text-slate-500 dark:text-slate-400"}`}
              >
                {isActive
                  ? "Online - Tunnel Active"
                  : "Offline - Tunnel Inactive"}
              </span>
            </div>

            {isActive && (
              <span className="px-3 py-1 rounded-instrument-full bg-emerald-50 dark:instrument-accent/20 instrument-accent dark:instrument-accent text-xs font-medium border instrument-accent dark:instrument-accent">
                Secure Connection
              </span>
            )}
          </div>

          {!isActive ? (
            <div className="max-w-md mx-auto py-8">
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-instrument-full bg-slate-50 dark:bg-slate-700 mb-4">
                  <Lock className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Setup Access Password
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Create a password to protect your remote session.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                    Session Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="bg-white dark:bg-slate-800 w-full px-4 py-3 instrument-input border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 focus:instrument-accent transition-all font-mono"
                    placeholder="Enter password..."
                  />
                </div>

                {error && (
                  <p className="text-sm text-red-600 dark:text-red-400 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" />
                    {error}
                  </p>
                )}

                <button
                  onClick={toggleTunnel}
                  disabled={loading || !password}
                  className="w-full instrument-button-primary flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Power className="w-5 h-5" />
                  {loading ? "Starting Tunnel..." : "Start Remote Access"}
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 dark:bg-slate-800/50 instrument-panel p-6 border border-slate-200 dark:border-slate-700">
              <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wider">
                Public Access URL
              </h3>

              <div className="flex items-center gap-2 mb-6">
                <div className="flex-1 bg-white dark:bg-slate-800 p-4 instrument-input border border-slate-200 dark:border-slate-700 font-mono instrument-accent dark:instrument-accent truncate">
                  {url}
                </div>
                <button
                  onClick={copyToClipboard}
                  className="p-4 instrument-input bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400 transition-all active:scale-95"
                  title="Copy URL"
                >
                  {copied ? (
                    <Check className="w-5 h-5 instrument-accent" />
                  ) : (
                    <Copy className="w-5 h-5" />
                  )}
                </button>
                <a
                  href={url!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 instrument-input bg-indigo-50 dark:instrument-accent/20 border instrument-accent dark:instrument-accent hover:instrument-accent dark:hover:instrument-accent/30 instrument-accent dark:instrument-accent transition-all"
                  title="Open URL"
                >
                  <ExternalLink className="w-5 h-5" />
                </a>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={toggleTunnel}
                  disabled={loading}
                  className="px-6 py-2 instrument-input bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 font-medium transition-all flex items-center gap-2"
                >
                  <Power className="w-4 h-4" />
                  {loading ? "Stopping..." : "Stop & Close Tunnel"}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/50 px-6 py-4 border-t border-slate-200 dark:border-slate-700">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 instrument-accent dark:instrument-accent flex-shrink-0 mt-0.5" />
            <div className="text-sm text-slate-600 dark:text-slate-400">
              <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1">
                Security Notice
              </p>
              <p>
                Your local server is exposed to the internet. Access is
                protected by your session password. Do not share your URL or
                password with untrusted parties. The tunnel will automatically
                close if the server restarts.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* MCP Server & API Key Section */}
      <div className="instrument-panel overflow-hidden">
        <div className="px-6 py-4 border-b border-app-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bot className="w-5 h-5 text-instrument-accent" />
            <div>
              <h2 className="text-base font-semibold text-app-text">
                {isTh ? "MCP Server & API Key สำหรับ AI Agent" : "MCP Server & Automation API Key"}
              </h2>
              <p className="text-xs text-app-muted">
                {isTh
                  ? "เชื่อมต่อ Claude Desktop, Cursor, Antigravity หรือ Script ผ่าน MCP (/mcp) และ REST API"
                  : "Connect Claude Desktop, Cursor, Antigravity, or custom agents via MCP (/mcp) or HTTP API"}
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              authConfig.authRequired
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                : "bg-slate-500/10 text-app-muted border-app-border"
            }`}
          >
            {authConfig.authRequired
              ? isTh
                ? "เปิดใช้ API Key แล้ว"
                : "API Key Protected"
              : isTh
                ? "เฉพาะ Localhost (ยังไม่ตั้ง Key)"
                : "Localhost Only (No Key)"}
          </span>
        </div>

        <div className="p-6 space-y-5">
          {/* API Key Management */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-app-muted flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                {isTh ? "Automation / MCP API Key" : "Automation / MCP API Key"}
              </label>
              <span className="text-[11px] font-mono text-app-muted">
                {authConfig.mcpUrl}
              </span>
            </div>

            {!isElectron() ? (
              <div className="px-4 py-3 rounded-lg border border-app-border bg-app-bg/50 text-xs text-app-muted">
                {isTh
                  ? "การจัดการ API Key พร้อมใช้งานบนแอป Desktop (Electron)"
                  : "API key management is available inside the Desktop app."}
              </div>
            ) : authConfig.envLocked ? (
              <div className="px-4 py-3 rounded-lg border border-amber-500/25 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
                {isTh
                  ? "กำลังใช้ API Key จาก Environment Variable (MODSCAN_API_TOKEN)"
                  : "API key is currently locked via MODSCAN_API_TOKEN environment variable."}
              </div>
            ) : authConfig.apiKey ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[220px] instrument-input flex items-center justify-between gap-2 px-3 font-mono text-xs">
                  <span className="truncate select-all">
                    {showKey ? authConfig.apiKey : authConfig.maskedKey}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="text-app-muted hover:text-app-text p-1"
                    title={showKey ? "Hide key" : "Reveal key"}
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!authConfig.apiKey) return;
                    navigator.clipboard.writeText(authConfig.apiKey);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 2000);
                  }}
                  className="instrument-button px-3 text-xs flex items-center gap-1.5"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey ? (isTh ? "คัดลอกแล้ว" : "Copied") : (isTh ? "คัดลอก Key" : "Copy Key")}
                </button>

                <button
                  type="button"
                  onClick={handleGenerateKey}
                  className="instrument-button px-3 text-xs flex items-center gap-1.5"
                  title={isTh ? "สุ่ม Key ใหม่" : "Rotate API key"}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isTh ? "สร้างใหม่" : "Rotate"}
                </button>

                <button
                  type="button"
                  onClick={handleClearKey}
                  className="instrument-button px-2.5 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1"
                  title={isTh ? "ปิดการใช้ API Key" : "Remove API key"}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-app-border bg-app-bg/40">
                <span className="text-xs text-app-muted">
                  {isTh
                    ? "โหมดเริ่มต้นอนุญาตเฉพาะ localhost (127.0.0.1) กดสร้าง API Key หากต้องการล็อกสิทธิ์หรือใช้ผ่าน Tunnel"
                    : "Localhost (127.0.0.1) works with zero setup; generate a key to enforce Bearer / X-API-Key auth."}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateKey}
                  className="instrument-button-primary px-3.5 text-xs flex items-center gap-1.5 shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {isTh ? "สร้าง API Key" : "Generate API Key"}
                </button>
              </div>
            )}
          </div>

          {/* Ready-to-Paste MCP Config */}
          <div className="space-y-2.5 pt-2 border-t border-app-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex bg-app-bg p-0.5 rounded-lg border border-app-border text-xs">
                <button
                  type="button"
                  onClick={() => setMcpTab("http")}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    mcpTab === "http"
                      ? "bg-app-surface text-app-text shadow-xs"
                      : "text-app-muted hover:text-app-text"
                  }`}
                >
                  HTTP MCP (/mcp)
                </button>
                <button
                  type="button"
                  onClick={() => setMcpTab("stdio")}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    mcpTab === "stdio"
                      ? "bg-app-surface text-app-text shadow-xs"
                      : "text-app-muted hover:text-app-text"
                  }`}
                >
                  Stdio (Claude / Cursor)
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(activeSnippet);
                  setCopiedConfig(true);
                  setTimeout(() => setCopiedConfig(false), 2000);
                }}
                className="instrument-button px-3 text-xs flex items-center gap-1.5"
              >
                {copiedConfig ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedConfig ? (isTh ? "คัดลอก Config แล้ว" : "Copied Config") : (isTh ? "คัดลอก MCP Config" : "Copy MCP Config")}
              </button>
            </div>

            <pre className="p-3.5 rounded-xl border border-app-border bg-app-bg/70 text-xs font-mono text-app-text overflow-x-auto leading-relaxed">
              {activeSnippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
