import { CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisJavascript = defineFeature(
  "OverlayAnalysisJavascript",
  "overlay_analysis_javascript",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_JAVASCRIPT",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT,
  },
);
