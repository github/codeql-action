import { defineFeature } from "./definition";

/**
 * Lowers the overlay minimum available disk space to 11 GB. The lowest enabled limit wins; if
 * none are enabled, the default applies.
 */
export const overlayAnalysisMinDisk11Gb = defineFeature(
  "OverlayAnalysisMinDisk11Gb",
  "overlay_analysis_min_disk_11_gb",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_11_GB",
    minimumVersion: undefined,
  },
);
