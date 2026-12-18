import { defineFeature } from "./definition";

/** Controls whether the Actions cache is checked for overlay build outcomes. */
export const overlayAnalysisStatusCheck = defineFeature(
  "OverlayAnalysisStatusCheck",
  "overlay_analysis_status_check",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_STATUS_CHECK",
    minimumVersion: undefined,
  },
);
