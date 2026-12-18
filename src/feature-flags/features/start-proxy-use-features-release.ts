import { defineFeature } from "./definition";

export const startProxyUseFeaturesRelease = defineFeature(
  "StartProxyUseFeaturesRelease",
  "start_proxy_use_features_release",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_START_PROXY_USE_FEATURES_RELEASE",
    minimumVersion: undefined,
  },
);
