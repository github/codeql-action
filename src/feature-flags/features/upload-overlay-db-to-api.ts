import { ToolsFeature } from "../../tools-features";

import { defineFeature } from "./definition";

export const uploadOverlayDbToApi = defineFeature(
  "UploadOverlayDbToApi",
  "upload_overlay_db_to_api",
  {
    defaultValue: false,
    envVar: "CODEQL_ACTION_UPLOAD_OVERLAY_DB_TO_API",
    minimumVersion: undefined,
    toolsFeature: ToolsFeature.BundleSupportsOverlay,
  },
);
