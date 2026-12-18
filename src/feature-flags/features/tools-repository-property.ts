import { defineFeature } from "./definition";

/** Whether to allow the `tools` input to be specified via a repository property. */
export const toolsRepositoryProperty = defineFeature(
  "ToolsRepositoryProperty",
  "tools_repository_property",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_TOOLS_REPOSITORY_PROPERTY",
    minimumVersion: undefined,
  },
);
