import type { ReleaseVersion } from "../../cli/version";
import type { ToolsFeature } from "../../tools-features";

export type FeatureConfig = {
  /**
   * Default value in environments where the feature flags API is not available,
   * such as GitHub Enterprise Server.
   */
  defaultValue: boolean;
  /**
   * Environment variable for explicitly enabling or disabling the feature.
   *
   * This overrides enablement status from the feature flags API.
   */
  envVar: string;
  /**
   * Whether the feature flag is part of the legacy feature flags API (defaults to false).
   *
   * These feature flags are included by default in the API response and do not need to be
   * explicitly requested.
   */
  legacyApi?: boolean;
  /**
   * Minimum version of the CLI, if applicable.
   *
   * Prefer using `ToolsFeature`s for future flags.
   */
  minimumVersion: ReleaseVersion | undefined;
  /** Required tools feature, if applicable. */
  toolsFeature?: ToolsFeature;
};

/**
 * The API strips the `codeql_action_` prefix, so omit it from API names.
 * Legacy feature names should end with `_enabled`.
 */
export function defineFeature<
  Key extends string,
  ApiName extends string,
  Config extends FeatureConfig,
>(key: Key, apiName: ApiName, config: Config) {
  return { key, apiName, config };
}
