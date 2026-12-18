import { defineFeature } from "./definition";

/**
 * Lowers the overlay minimum available disk space to 13 GB. The lowest enabled limit wins; if
 * none are enabled, the default applies.
 */
export const overlayAnalysisMinDisk13Gb = defineFeature(
  "OverlayAnalysisMinDisk13Gb",
  "overlay_analysis_min_disk_13_gb",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_13_GB",
    minimumVersion: undefined,
  },
);
