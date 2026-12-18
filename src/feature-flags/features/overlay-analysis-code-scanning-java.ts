import { CODEQL_OVERLAY_MINIMUM_VERSION_JAVA } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningJava = defineFeature(
  "OverlayAnalysisCodeScanningJava",
  "overlay_analysis_code_scanning_java",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_JAVA",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVA,
  },
);
