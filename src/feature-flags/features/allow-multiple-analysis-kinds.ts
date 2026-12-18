import { defineFeature } from "./definition";

/** Controls whether we allow multiple values for the `analysis-kinds` input. */
export const allowMultipleAnalysisKinds = defineFeature(
  "AllowMultipleAnalysisKinds",
  "allow_multiple_analysis_kinds",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_ALLOW_MULTIPLE_ANALYSIS_KINDS",
    minimumVersion: undefined,
  },
);
