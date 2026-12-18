import { defineFeature } from "./definition";

export const diffInformedQueries = defineFeature(
  "DiffInformedQueries",
  "diff_informed_queries",
  {
    defaultValue: true,
    envVar: "CODEQL_ACTION_DIFF_INFORMED_QUERIES",
    minimumVersion: "2.21.0",
  },
);
