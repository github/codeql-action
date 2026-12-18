import { defineFeature } from "./definition";

/**
 * Controls whether debug mode produces and uploads debug artifacts in the `init` post step.
 * Debug artifacts also require a minimum CodeQL CLI version; see `isDebugArtifactEnabled`.
 */
export const debugArtifacts = {
  ...defineFeature("DebugArtifacts", "debug_artifacts", {
    defaultValue: true,
    envVar: "CODEQL_ACTION_DEBUG_ARTIFACTS",
    // The minimum CLI version for debug artifacts is checked in `isDebugArtifactEnabled` instead, so
    // that the warning it logs says whether the CLI is too old or the feature is disabled.
    minimumVersion: undefined,
  }),
  requiresCLI: true,
} as const;
