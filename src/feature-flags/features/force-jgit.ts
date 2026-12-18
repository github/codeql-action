import { defineFeature } from "./definition";

/**
 * Emergency override that forces the CodeQL CLI to use the JGit-based Git backend instead of its
 * default backend selection.
 */
export const forceJGit = defineFeature("ForceJGit", "force_jgit", {
  defaultValue: false,
  envVar: "CODEQL_ACTION_FORCE_JGIT",
  minimumVersion: undefined,
});
