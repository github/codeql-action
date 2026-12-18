import { defineFeature } from "./definition";

export const csharpNewCacheKey = defineFeature(
  "CsharpNewCacheKey",
  "csharp_new_cache_key",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CSHARP_NEW_CACHE_KEY",
    minimumVersion: undefined,
  },
);
