import { CODEQL_OVERLAY_MINIMUM_VERSION_CPP } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningCpp = defineFeature(
  "OverlayAnalysisCodeScanningCpp",
  "overlay_analysis_code_scanning_cpp",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_CPP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CPP,
  },
);
