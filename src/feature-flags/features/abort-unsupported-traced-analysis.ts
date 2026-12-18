import { defineFeature } from "./definition";

/** Whether we should fail early if we detect that traced analysis is unsupported. */
export const abortUnsupportedTracedAnalysis = defineFeature(
  "AbortUnsupportedTracedAnalysis",
  "abort_unsupported_traced_analysis",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_ABORT_UNSUPPORTED_TRACED_ANALYSIS",
    minimumVersion: undefined,
  },
);
