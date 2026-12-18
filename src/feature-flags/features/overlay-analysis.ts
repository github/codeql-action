import { defineFeature } from "./definition";

export const overlayAnalysis = defineFeature(
  "OverlayAnalysis",
  "overlay_analysis_v2",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS",
    // The minimum CLI version for overlay analysis is checked in `validateOverlayDatabaseMode`
    // instead, which logs a warning if the CLI is too old.
    minimumVersion: undefined,
  },
);
