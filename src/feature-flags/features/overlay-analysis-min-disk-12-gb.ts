import { defineFeature } from "./definition";

/**
 * Lowers the overlay minimum available disk space to 12 GB. The lowest enabled limit wins; if
 * none are enabled, the default applies.
 */
export const overlayAnalysisMinDisk12Gb = defineFeature(
  "OverlayAnalysisMinDisk12Gb",
  "overlay_analysis_min_disk_12_gb",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_12_GB",
    minimumVersion: undefined,
  },
);
