import { defineFeature } from "./definition";

/**
 * Lowers the overlay minimum available disk space to 10 GB. The lowest enabled limit wins; if
 * none are enabled, the default applies.
 */
export const overlayAnalysisMinDisk10Gb = defineFeature(
  "OverlayAnalysisMinDisk10Gb",
  "overlay_analysis_min_disk_10_gb",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_10_GB",
    minimumVersion: undefined,
  },
);
