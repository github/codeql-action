import { CODEQL_OVERLAY_MINIMUM_VERSION_RUBY } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCodeScanningRuby = defineFeature(
  "OverlayAnalysisCodeScanningRuby",
  "overlay_analysis_code_scanning_ruby",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_RUBY",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_RUBY,
  },
);
