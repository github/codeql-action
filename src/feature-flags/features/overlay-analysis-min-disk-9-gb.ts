import { defineFeature } from "./definition";

/**
 * Lowers the overlay minimum available disk space to 9 GB. The lowest enabled limit wins; if
 * none are enabled, the default applies.
 */
export const overlayAnalysisMinDisk9Gb = defineFeature(
  "OverlayAnalysisMinDisk9Gb",
  "overlay_analysis_min_disk_9_gb",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_9_GB",
    minimumVersion: undefined,
  },
);
