import { CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningJavascript = defineFeature(
  "OverlayAnalysisCodeScanningJavascript",
  "overlay_analysis_code_scanning_javascript",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_JAVASCRIPT",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT,
  },
);
