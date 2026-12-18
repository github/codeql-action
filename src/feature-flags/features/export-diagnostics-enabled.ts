import { defineFeature } from "./definition";

export const exportDiagnosticsEnabled = defineFeature(
  "ExportDiagnosticsEnabled",
  "export_diagnostics_enabled",
  {
    defaultValue: true,
    envVar: "CODEQL_ACTION_EXPORT_DIAGNOSTICS",
    legacyApi: true,
    minimumVersion: undefined,
  },
);
