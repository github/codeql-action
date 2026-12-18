import { ToolsFeature } from "../../tools-features";

import { defineFeature } from "./definition";

/** Note that this currently only disables baseline file coverage information. */
export const skipFileCoverageOnPrs = defineFeature(
  "SkipFileCoverageOnPrs",
  "skip_file_coverage_on_prs",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_SKIP_FILE_COVERAGE_ON_PRS",
    minimumVersion: undefined,
    toolsFeature: ToolsFeature.SuppressesMissingFileBaselineWarning,
  },
);
