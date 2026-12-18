import { CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningCsharp = defineFeature(
  "OverlayAnalysisCodeScanningCsharp",
  "overlay_analysis_code_scanning_csharp",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_CSHARP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP,
  },
);
