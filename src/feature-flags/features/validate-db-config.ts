import { defineFeature } from "./definition";

export const validateDbConfig = defineFeature(
  "ValidateDbConfig",
  "validate_db_config",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_VALIDATE_DB_CONFIG",
    minimumVersion: undefined,
  },
);
