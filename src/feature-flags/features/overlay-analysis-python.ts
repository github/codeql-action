import { CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisPython = defineFeature(
  "OverlayAnalysisPython",
  "overlay_analysis_python",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_PYTHON",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON,
  },
);
