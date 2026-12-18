import { CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningPython = defineFeature(
  "OverlayAnalysisCodeScanningPython",
  "overlay_analysis_code_scanning_python",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_PYTHON",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON,
  },
);
