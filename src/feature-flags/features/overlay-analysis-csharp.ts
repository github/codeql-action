import { CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisCsharp = defineFeature(
  "OverlayAnalysisCsharp",
  "overlay_analysis_csharp",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CSHARP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP,
  },
);
