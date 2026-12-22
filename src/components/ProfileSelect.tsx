"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, X, Check } from "lucide-react";
import type { DeviceProfile } from "@/lib/device-profiles";

interface ProfileSelectProps {
  profiles: DeviceProfile[];
  value: string;
  onChange: (profileId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
  showDetails?: boolean;
}

export default function ProfileSelect({
  profiles,
  value,
  onChange,
  placeholder = "— No profile (manual) —",
  emptyLabel = "— No profile (manual / clear) —",
  searchPlaceholder = "Type to search brand, model, or sensor…",
  ariaLabel = "Select device profile",
  className = "",
  compact = false,
  showDetails = false,
}: ProfileSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(
    () => profiles.find((p) => p.id === value) || null,
    [profiles, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const hay = [
        p.manufacturer,
        p.model,
        p.category,
        p.verificationStatus,
        ...(p.tags || []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [profiles, query]);

  const categories = useMemo(
    () => Array.from(new Set(filtered.map((p) => p.category))),
    [filtered],
  );

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 290 && rect.top > spaceBelow;
    const width = Math.max(rect.width, 300);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: Math.min(rect.left, maxLeft),
      width,
      openUp,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const timer = setTimeout(() => inputRef.current?.focus(), 10);

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();

    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  const handleSelect = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery("");
  };

  const labelText = selected
    ? showDetails
      ? `${selected.manufacturer} ${selected.model} — ${selected.category}`
      : `${selected.manufacturer} ${selected.model}`
    : placeholder;

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`instrument-input w-full min-w-0 flex items-center justify-between gap-2 text-left ${
          compact ? "text-xs px-2.5" : "text-sm px-3"
        }`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selected ? "text-app-text font-medium" : "text-app-muted"
          }`}
        >
          {labelText}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selected && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selected profile"
              onClick={(e) => {
                e.stopPropagation();
                handleSelect("");
              }}
              className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-app-muted hover:text-app-text"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className="w-3.5 h-3.5 text-app-muted" />
        </span>
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUp ? "translateY(-100%)" : undefined,
              zIndex: 9999,
            }}
            className="rounded-instrument border border-app-border bg-app-surface shadow-xl overflow-hidden"
          >
            <div className="p-2 border-b border-app-border bg-[var(--surface-2)] flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-app-muted shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered.length === 1) {
                    e.preventDefault();
                    handleSelect(filtered[0].id);
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-app-text placeholder:text-app-muted focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-app-muted hover:text-app-text"
                  aria-label="Clear search query"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-app-border/40">
              {!query.trim() && (
                <button
                  type="button"
                  onClick={() => handleSelect("")}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-app-muted/10 transition-colors ${
                    value === ""
                      ? "bg-instrument-accent/10 text-instrument-accent font-medium"
                      : "text-app-muted"
                  }`}
                >
                  <span>{emptyLabel}</span>
                  {value === "" && <Check className="w-3.5 h-3.5" />}
                </button>
              )}

              {filtered.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-app-muted">
                  No matching device profiles for &ldquo;{query}&rdquo;
                </div>
              ) : (
                categories.map((cat) => (
                  <div key={cat} className="py-1">
                    <div className="px-3 py-1 text-[10px] font-mono text-app-muted bg-[var(--surface-2)]/60">
                      {cat}
                    </div>
                    {filtered
                      .filter((p) => p.category === cat)
                      .map((p) => {
                        const isSelected = p.id === value;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelect(p.id)}
                            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-instrument-accent/10 transition-colors ${
                              isSelected ? "bg-instrument-accent/10" : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-app-text truncate">
                                {p.manufacturer} {p.model}
                              </div>
                              <div className="text-[11px] font-mono text-app-muted truncate">
                                {p.registers.length} regs · {p.defaultBaudRate} bps · {p.verificationStatus}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-instrument-accent shrink-0" />
                            )}
                          </button>
                        );
                      })}
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
