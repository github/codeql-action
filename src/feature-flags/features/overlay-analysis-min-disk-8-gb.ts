import { defineFeature } from "./definition";

/**
 * Lowers the overlay minimum available disk space to 8 GB. The lowest enabled limit wins; if
 * none are enabled, the default applies.
 */
export const overlayAnalysisMinDisk8Gb = defineFeature(
  "OverlayAnalysisMinDisk8Gb",
  "overlay_analysis_min_disk_8_gb",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_8_GB",
    minimumVersion: undefined,
  },
);
