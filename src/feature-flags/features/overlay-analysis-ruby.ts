import { CODEQL_OVERLAY_MINIMUM_VERSION_RUBY } from "../../overlay";

import { defineFeature } from "./definition";

export const overlayAnalysisRuby = defineFeature(
  "OverlayAnalysisRuby",
  "overlay_analysis_ruby",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_RUBY",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_RUBY,
  },
);
