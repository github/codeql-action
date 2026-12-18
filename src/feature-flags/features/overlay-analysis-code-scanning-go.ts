import { CODEQL_OVERLAY_MINIMUM_VERSION_GO } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningGo = defineFeature(
  "OverlayAnalysisCodeScanningGo",
  "overlay_analysis_code_scanning_go",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_GO",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_GO,
  },
);
