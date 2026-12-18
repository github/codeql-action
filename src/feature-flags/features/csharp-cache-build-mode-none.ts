import { defineFeature } from "./definition";

export const csharpCacheBuildModeNone = defineFeature(
  "CsharpCacheBuildModeNone",
  "csharp_cache_bmn",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CSHARP_CACHE_BMN",
    minimumVersion: undefined,
  },
);
