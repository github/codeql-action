import { defineFeature } from "./definition";

export const disableKotlinAnalysisEnabled = defineFeature(
  "DisableKotlinAnalysisEnabled",
  "disable_kotlin_analysis_enabled",
  {
    defaultValue: false,
    envVar: "CODEQL_DISABLE_KOTLIN_ANALYSIS",
    legacyApi: true,
    minimumVersion: undefined,
  },
);
