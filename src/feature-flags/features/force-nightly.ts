import { defineFeature } from "./definition";

export const forceNightly = defineFeature("ForceNightly", "force_nightly", {
  defaultValue: false,
  envVar: "CODEQL_ACTION_FORCE_NIGHTLY",
  minimumVersion: undefined,
});
