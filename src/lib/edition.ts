export type AppEdition = "community" | "professional" | "team";

export type EditionFeature =
  | "core_modbus"
  | "diagnostics_basic"
  | "remote_tunnel"
  | "register_map_io"
  | "commissioning_report"
  | "device_profiles"
  | "session_comparison"
  | "company_branding"
  | "team_library";

const EDITION_MATRIX: Record<AppEdition, readonly EditionFeature[]> = {
  community: [
    "core_modbus",
    "diagnostics_basic",
    "remote_tunnel",
    "register_map_io",
    "commissioning_report",
    "device_profiles",
    "session_comparison",
  ],
  professional: [
    "core_modbus",
    "diagnostics_basic",
    "remote_tunnel",
    "register_map_io",
    "commissioning_report",
    "device_profiles",
    "session_comparison",
    "company_branding",
  ],
  team: [
    "core_modbus",
    "diagnostics_basic",
    "remote_tunnel",
    "register_map_io",
    "commissioning_report",
    "device_profiles",
    "session_comparison",
    "company_branding",
    "team_library",
  ],
};

export function getCurrentEdition(): AppEdition {
  const raw = (process.env.NEXT_PUBLIC_EDITION || "community").toLowerCase();
  if (raw === "professional" || raw === "pro" || raw === "business") {
    return "professional";
  }
  if (raw === "team" || raw === "enterprise") {
    return "team";
  }
  return "community";
}

export function getEditionFeatures(edition: AppEdition = getCurrentEdition()): readonly EditionFeature[] {
  return EDITION_MATRIX[edition];
}

export function hasEditionFeature(
  feature: EditionFeature,
  edition: AppEdition = getCurrentEdition(),
): boolean {
  return EDITION_MATRIX[edition].includes(feature);
}
