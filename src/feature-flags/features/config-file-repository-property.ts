import { defineFeature } from "./definition";

/** Whether to allow the `config-file` input to be specified via a repository property. */
export const configFileRepositoryProperty = defineFeature(
  "ConfigFileRepositoryProperty",
  "config_file_repository_property",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CONFIG_FILE_REPOSITORY_PROPERTY",
    minimumVersion: undefined,
  },
);
