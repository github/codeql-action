import { defineFeature } from "./definition";

export const javaNetworkDebugging = defineFeature(
  "JavaNetworkDebugging",
  "java_network_debugging",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_JAVA_NETWORK_DEBUGGING",
    minimumVersion: undefined,
  },
);
