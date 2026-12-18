import { defineFeature } from "./definition";

/** Allows supported properties of configuration files to be merged. */
export const allowMergeConfigFiles = defineFeature(
  "AllowMergeConfigFiles",
  "allow_merge_config_files",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_ALLOW_MERGE_CONFIG_FILES",
    minimumVersion: undefined,
  },
);
