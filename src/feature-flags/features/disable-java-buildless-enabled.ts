import { defineFeature } from "./definition";

export const disableJavaBuildlessEnabled = defineFeature(
  "DisableJavaBuildlessEnabled",
  "disable_java_buildless_enabled",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_DISABLE_JAVA_BUILDLESS",
    legacyApi: true,
    minimumVersion: undefined,
  },
);
