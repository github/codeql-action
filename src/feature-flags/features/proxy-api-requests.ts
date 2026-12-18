import { defineFeature } from "./definition";

/** Routes (some) API requests through the registry proxy. */
export const proxyApiRequests = defineFeature(
  "ProxyApiRequests",
  "proxy_api_requests",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_PROXY_API_REQUESTS",
    minimumVersion: undefined,
  },
);
