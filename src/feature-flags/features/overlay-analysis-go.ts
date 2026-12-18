import { CODEQL_OVERLAY_MINIMUM_VERSION_GO } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisGo = defineFeature(
  "OverlayAnalysisGo",
  "overlay_analysis_go",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_GO",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_GO,
  },
);
