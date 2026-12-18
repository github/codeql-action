import { defineFeature } from "./definition";

/** Controls whether hardware checks are skipped for overlay analysis. */
export const overlayAnalysisSkipResourceChecks = defineFeature(
  "OverlayAnalysisSkipResourceChecks",
  "overlay_analysis_skip_resource_checks",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_SKIP_RESOURCE_CHECKS",
    minimumVersion: undefined,
  },
);
