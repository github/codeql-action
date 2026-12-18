import { defineFeature } from "./definition";

export const ignoreGeneratedFiles = defineFeature(
  "IgnoreGeneratedFiles",
  "ignore_generated_files",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_IGNORE_GENERATED_FILES",
    minimumVersion: undefined,
  },
);
