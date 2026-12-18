import { CODEQL_OVERLAY_MINIMUM_VERSION_JAVA } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisJava = defineFeature(
  "OverlayAnalysisJava",
  "overlay_analysis_java",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_JAVA",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVA,
  },
);
