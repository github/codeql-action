import { defineFeature } from "./definition";

/**
 * Whether to check for unsupported traced analysis. Primarily intended as an override to disable
 * the check if it causes problems somehow.
 */
export const checkUnsupportedTracedAnalysis = defineFeature(
  "CheckUnsupportedTracedAnalysis",
  "check_unsupported_traced_analysis",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CHECK_UNSUPPORTED_TRACED_ANALYSIS",
    minimumVersion: undefined,
  },
);
