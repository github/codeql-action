import { defineFeature } from "./definition";

export const qaTelemetryEnabled = defineFeature(
  "QaTelemetryEnabled",
  "qa_telemetry_enabled",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_QA_TELEMETRY",
    legacyApi: true,
    minimumVersion: undefined,
  },
);
