import { defineFeature } from "./definition";

export const disableCsharpBuildless = defineFeature(
  "DisableCsharpBuildless",
  "disable_csharp_buildless",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_DISABLE_CSHARP_BUILDLESS",
    minimumVersion: undefined,
  },
);
