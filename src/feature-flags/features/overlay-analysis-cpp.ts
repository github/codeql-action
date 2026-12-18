import { CODEQL_OVERLAY_MINIMUM_VERSION_CPP } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCpp = defineFeature(
  "OverlayAnalysisCpp",
  "overlay_analysis_cpp",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CPP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CPP,
  },
);
