import { defineFeature } from "./definition";

/** Controls whether overlay build failures on the default branch are stored in the Actions cache. */
export const overlayAnalysisStatusSave = defineFeature(
  "OverlayAnalysisStatusSave",
  "overlay_analysis_status_save",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_STATUS_SAVE",
    minimumVersion: undefined,
  },
);
