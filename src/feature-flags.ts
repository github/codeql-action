import * as fs from "fs";
import * as path from "path";

import * as semver from "semver";

import { getApiClient } from "./api-client";
import type { ReleaseVersion } from "./cli/version";
import type { CodeQL } from "./codeql";
import * as defaults from "./defaults.json";
import { Feature } from "./feature-flags/features";
import { Logger } from "./logging";
import {
  CODEQL_OVERLAY_MINIMUM_VERSION_CPP,
  CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP,
  CODEQL_OVERLAY_MINIMUM_VERSION_GO,
  CODEQL_OVERLAY_MINIMUM_VERSION_JAVA,
  CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT,
  CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON,
  CODEQL_OVERLAY_MINIMUM_VERSION_RUBY,
} from "./overlay";
import { RepositoryNwo } from "./repository";
import { ToolsFeature } from "./tools-features";
import * as util from "./util";

export { Feature } from "./feature-flags/features";

const DEFAULT_VERSION_FEATURE_FLAG_PREFIX = "default_codeql_version_";
const DEFAULT_VERSION_FEATURE_FLAG_SUFFIX = "_enabled";

/**
 * The first version of the CodeQL Bundle that shipped with zstd-compressed bundles.
 *
 * This is now below the minimum version of CodeQL, but we keep this around because we currently set
 * up CodeQL before checking that the version is new enough.
 */
export const CODEQL_VERSION_ZSTD_BUNDLE = "2.19.0";

const LINKED_CODEQL_VERSION: CodeQLVersionInfo = {
  cliVersion: defaults.cliVersion,
  tagName: defaults.bundleVersion,
};

export interface CodeQLVersionInfo {
  /** The version number of the CodeQL CLI, e.g. `2.19.0`. */
  cliVersion: string;
  /**
   * The tag name of the CodeQL Bundle associated with this version, e.g. `codeql-bundle-v2.19.0`.
   */
  tagName: string;
}

export interface CodeQLDefaultVersionInfo {
  /**
   * CodeQL CLI versions that are enabled as defaults, sorted from highest to lowest.
   *
   * Guaranteed to be non-empty. When feature flags are unavailable, this falls back to a single
   * entry containing the version pinned in `defaults.json`.
   */
  enabledVersions: CodeQLVersionInfo[];
  /**
   * If accessed, whether the tools feature flags are valid, i.e. contain at least one enabled
   * version.
   */
  toolsFeatureFlagsValid?: boolean;
}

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
  /**
   * Custom notice logged by `getValue` when `minimumVersion` disables this
   * feature. If omitted, the notice names the feature and its minimum version.
   * Set this only for features with a `minimumVersion`.
   */
  minimumVersionNotMetMessage?: string;
  /** Required tools feature, if applicable. */
  toolsFeature?: ToolsFeature;
};

export const featureConfig = {
  [Feature.AllowMergeConfigFiles]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_ALLOW_MERGE_CONFIG_FILES",
    minimumVersion: undefined,
  },
  [Feature.AllowMultipleAnalysisKinds]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_ALLOW_MULTIPLE_ANALYSIS_KINDS",
    minimumVersion: undefined,
  },
  [Feature.CheckUnsupportedTracedAnalysis]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CHECK_UNSUPPORTED_TRACED_ANALYSIS",
    minimumVersion: undefined,
  },
  [Feature.ConfigFileRepositoryProperty]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CONFIG_FILE_REPOSITORY_PROPERTY",
    minimumVersion: undefined,
  },
  [Feature.CppDependencyInstallation]: {
    defaultValue: false,
    envVar: "CODEQL_EXTRACTOR_CPP_AUTOINSTALL_DEPENDENCIES",
    legacyApi: true,
    minimumVersion: undefined,
  },
  [Feature.CsharpCacheBuildModeNone]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CSHARP_CACHE_BMN",
    minimumVersion: undefined,
  },
  [Feature.CsharpNewCacheKey]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_CSHARP_NEW_CACHE_KEY",
    minimumVersion: undefined,
  },
  [Feature.DebugArtifacts]: {
    defaultValue: true,
    envVar: "CODEQL_ACTION_DEBUG_ARTIFACTS",
    // The minimum CLI version for debug artifacts is checked in `isDebugArtifactEnabled` instead, so
    // that the warning it logs says whether the CLI is too old or the feature is disabled.
    minimumVersion: undefined,
  },
  [Feature.DiffInformedQueries]: {
    defaultValue: true,
    envVar: "CODEQL_ACTION_DIFF_INFORMED_QUERIES",
    minimumVersion: "2.21.0",
  },
  [Feature.DisableCsharpBuildless]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_DISABLE_CSHARP_BUILDLESS",
    minimumVersion: undefined,
  },
  [Feature.DisableJavaBuildlessEnabled]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_DISABLE_JAVA_BUILDLESS",
    legacyApi: true,
    minimumVersion: undefined,
  },
  [Feature.DisableKotlinAnalysisEnabled]: {
    defaultValue: false,
    envVar: "CODEQL_DISABLE_KOTLIN_ANALYSIS",
    legacyApi: true,
    minimumVersion: undefined,
  },
  [Feature.ExportDiagnosticsEnabled]: {
    defaultValue: true,
    envVar: "CODEQL_ACTION_EXPORT_DIAGNOSTICS",
    legacyApi: true,
    minimumVersion: undefined,
  },
  [Feature.ForceJGit]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_FORCE_JGIT",
    minimumVersion: undefined,
  },
  [Feature.ForceNightly]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_FORCE_NIGHTLY",
    minimumVersion: undefined,
  },
  [Feature.IgnoreGeneratedFiles]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_IGNORE_GENERATED_FILES",
    minimumVersion: undefined,
  },
  [Feature.JavaNetworkDebugging]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_JAVA_NETWORK_DEBUGGING",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysis]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS",
    // The minimum CLI version for overlay analysis is checked in `validateOverlayDatabaseMode`
    // instead, which logs a warning if the CLI is too old.
    minimumVersion: undefined,
  },
  // Per-language overlay feature flags. Each has minimumVersion set to the
  // minimum CLI version that supports overlay analysis for that language.
  // Only languages that are GA or in staff-ship should have feature flags here.
  [Feature.OverlayAnalysisCodeScanningCpp]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_CPP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CPP,
  },
  [Feature.OverlayAnalysisCodeScanningCsharp]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_CSHARP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP,
  },
  [Feature.OverlayAnalysisCodeScanningGo]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_GO",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_GO,
  },
  [Feature.OverlayAnalysisCodeScanningJava]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_JAVA",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVA,
  },
  [Feature.OverlayAnalysisCodeScanningJavascript]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_JAVASCRIPT",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT,
  },
  [Feature.OverlayAnalysisCodeScanningPython]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_PYTHON",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON,
  },
  [Feature.OverlayAnalysisCodeScanningRuby]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CODE_SCANNING_RUBY",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_RUBY,
  },
  [Feature.OverlayAnalysisCpp]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CPP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CPP,
  },
  [Feature.OverlayAnalysisCsharp]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_CSHARP",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_CSHARP,
  },
  [Feature.OverlayAnalysisGo]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_GO",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_GO,
  },
  [Feature.OverlayAnalysisJava]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_JAVA",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVA,
  },
  [Feature.OverlayAnalysisJavascript]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_JAVASCRIPT",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_JAVASCRIPT,
  },
  [Feature.OverlayAnalysisPython]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_PYTHON",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_PYTHON,
  },
  [Feature.OverlayAnalysisRuby]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_RUBY",
    minimumVersion: CODEQL_OVERLAY_MINIMUM_VERSION_RUBY,
  },
  // Other overlay-related feature flags
  [Feature.OverlayAnalysisMinDisk8Gb]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_8_GB",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisMinDisk9Gb]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_9_GB",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisMinDisk10Gb]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_10_GB",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisMinDisk11Gb]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_11_GB",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisMinDisk12Gb]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_12_GB",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisMinDisk13Gb]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_MIN_DISK_13_GB",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisStatusCheck]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_STATUS_CHECK",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisStatusSave]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_STATUS_SAVE",
    minimumVersion: undefined,
  },
  [Feature.OverlayAnalysisSkipResourceChecks]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_OVERLAY_ANALYSIS_SKIP_RESOURCE_CHECKS",
    minimumVersion: undefined,
  },
  [Feature.QaTelemetryEnabled]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_QA_TELEMETRY",
    legacyApi: true,
    minimumVersion: undefined,
  },
  [Feature.ProxyApiRequests]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_PROXY_API_REQUESTS",
    minimumVersion: undefined,
  },
  [Feature.SkipFileCoverageOnPrs]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_SKIP_FILE_COVERAGE_ON_PRS",
    minimumVersion: undefined,
    toolsFeature: ToolsFeature.SuppressesMissingFileBaselineWarning,
  },
  [Feature.StartProxyUseFeaturesRelease]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_START_PROXY_USE_FEATURES_RELEASE",
    minimumVersion: undefined,
  },
  [Feature.AbortUnsupportedTracedAnalysis]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_ABORT_UNSUPPORTED_TRACED_ANALYSIS",
    minimumVersion: undefined,
  },
  [Feature.ToolsRepositoryProperty]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_TOOLS_REPOSITORY_PROPERTY",
    minimumVersion: undefined,
  },
  [Feature.UploadOverlayDbToApi]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_UPLOAD_OVERLAY_DB_TO_API",
    minimumVersion: undefined,
    toolsFeature: ToolsFeature.BundleSupportsOverlay,
  },
  [Feature.ValidateDbConfig]: {
    defaultValue: false,
    envVar: "CODEQL_ACTION_VALIDATE_DB_CONFIG",
    minimumVersion: undefined,
  },
} satisfies Record<Feature, FeatureConfig>;

/** A feature whose enablement does not depend on the version of the CodeQL CLI. */
export type FeatureWithoutCLI = {
  [K in Feature]: (typeof featureConfig)[K] extends
    | {
        minimumVersion: string;
      }
    | {
        toolsFeature: ToolsFeature;
      }
    ? never
    : K;
}[keyof typeof featureConfig];

/** The result of the first check that determines whether a feature is enabled. */
export enum FeatureEnablementReason {
  /** The feature is enabled by its environment variable, API value, or default. */
  Enabled = "enabled",
  /** The feature's environment variable explicitly disables it. */
  DisabledByEnvironment = "disabled-by-environment",
  /**
   * The CLI is older than the feature's minimum version. This check runs
   * before any API lookup and does not imply the API flag is enabled.
   */
  MinimumCliVersionNotMet = "minimum-cli-version-not-met",
  /** The CLI does not support the required tools feature. */
  RequiredToolsFeatureNotSupported = "required-tools-feature-not-supported",
  /** The feature flags API explicitly disables the feature. */
  DisabledByApi = "disabled-by-api",
  /** No other check determined enablement, and the configured default is disabled. */
  DisabledByDefault = "disabled-by-default",
}

export interface FeatureEnablement {
  /**
   * Returns the set of default CodeQL CLI versions to consider, sorted from
   * highest to lowest. The first entry is the version that the CodeQL Action
   * will use by default. The list is always non-empty.
   */
  getEnabledDefaultCliVersions(
    variant: util.GitHubVariant,
  ): Promise<CodeQLDefaultVersionInfo>;
  /**
   * Checks enablement without a CodeQL CLI instance.
   *
   * @param feature The feature to check, which must not have a CLI requirement.
   * @returns Whether the feature is enabled.
   */
  getValue(feature: FeatureWithoutCLI): Promise<boolean>;
  /**
   * Checks enablement and logs a notice if the CLI is older than the feature's
   * minimum version, at most once per feature per action step.
   *
   * @param feature The feature to check.
   * @param codeql The CodeQL instance used to check any CLI requirements.
   * @returns Whether the feature is enabled.
   */
  getValue(feature: Feature, codeql: CodeQL): Promise<boolean>;
  /**
   * Evaluates a feature that has no CLI requirement. Does not emit a
   * minimum-version notice.
   *
   * @param feature The feature to check, which must not have a CLI requirement.
   * @returns The result of the first decisive enablement check.
   * @throws {Error} If called at runtime with a feature that has a CLI requirement.
   */
  getEnablementReason(
    feature: FeatureWithoutCLI,
  ): Promise<FeatureEnablementReason>;
  /**
   * Evaluates a feature without emitting or marking the minimum-version notice
   * as logged. A CLI requirement can disable the feature before the API lookup.
   *
   * @param feature The feature to check.
   * @param codeql The CodeQL instance used to check any CLI requirements.
   * @returns The result of the first decisive enablement check.
   * @throws {Error} If `codeql` is missing at runtime and the feature has a CLI requirement.
   */
  getEnablementReason(
    feature: Feature,
    codeql: CodeQL,
  ): Promise<FeatureEnablementReason>;
}

/**
 * A response from the GitHub API that contains feature flag enablement information for the CodeQL
 * Action.
 *
 * It maps feature flags to whether they are enabled or not.
 */
type GitHubFeatureFlagsApiResponse = Partial<Record<Feature, boolean>>;

export const FEATURE_FLAGS_FILE_NAME = "cached-feature-flags.json";

/**
 * Features whose minimum-version notice has already been logged in this
 * action step. Evaluators in the same process share this set.
 */
const featuresNotifiedForMinimumVersion = new Set<Feature>();

/** Clears notice history between tests that model separate action steps. */
export function resetFeatureDisabledNotifications(): void {
  featuresNotifiedForMinimumVersion.clear();
}

/**
 * Determines the enablement status of a number of features locally without
 * consulting the GitHub API.
 */
class OfflineFeatures implements FeatureEnablement {
  constructor(protected readonly logger: Logger) {}

  async getEnabledDefaultCliVersions(
    _variant: util.GitHubVariant,
  ): Promise<CodeQLDefaultVersionInfo> {
    return {
      enabledVersions: [LINKED_CODEQL_VERSION],
    };
  }

  /**
   * Gets the `FeatureConfig` for `feature`.
   */
  getFeatureConfig(feature: Feature): FeatureConfig {
    // Narrow the type to FeatureConfig to avoid type errors. To avoid unsafe use of `as`, we
    // check that the required properties exist using `satisfies`.
    return featureConfig[feature] satisfies FeatureConfig;
  }

  /**
   * Determines whether `feature` is enabled. The offline evaluator does this
   * without consulting the GitHub API. The online evaluator only uses the API
   * flag if the environment and CLI checks do not determine enablement.
   *
   * An explicit environment disable takes precedence over CLI checks. If the
   * minimum version check disables the feature, a notice is logged at most
   * once per feature per action step.
   *
   * @param feature The feature to check.
   * @param codeql An optional CodeQL object. If provided, and a `minimumVersion` is specified for the
   *        feature, the version of the CodeQL CLI will be checked against the minimum version.
   *        If the version is less than the minimum version, the feature will be considered
   *        disabled. If not provided, and a `minimumVersion` is specified for the feature, then
   *        this function will throw.
   * @returns true if the feature is enabled, false otherwise.
   *
   * @throws if a `minimumVersion` is specified for the feature, and `codeql` is not provided.
   *         This also throws if the feature requires a tools feature and `codeql` is not provided.
   */
  async getValue(feature: Feature, codeql?: CodeQL): Promise<boolean> {
    const reason = await this.getEnablementReason(feature, codeql);
    if (reason === FeatureEnablementReason.MinimumCliVersionNotMet) {
      this.notifyUserFeatureWasDisabled(feature);
    }
    return reason === FeatureEnablementReason.Enabled;
  }

  /**
   * Evaluates local overrides and CLI requirements before consulting the
   * configured value. Does not emit or mark the minimum-version notice as logged.
   *
   * @param feature The feature to check.
   * @param codeql The CodeQL instance, required if the feature specifies a
   * minimum CLI version or a required tools feature.
   * @returns The result of the first decisive enablement check.
   * @throws {Error} If the feature has a CLI requirement and `codeql` is missing.
   */
  async getEnablementReason(
    feature: Feature,
    codeql?: CodeQL,
  ): Promise<FeatureEnablementReason> {
    return (
      (await this.getOfflineEnablementReason(feature, codeql)) ??
      (await this.getConfiguredEnablementReason(feature))
    );
  }

  /**
   * Logs the custom or default minimum-version notice if it has not already
   * been logged for this feature in the current action step.
   *
   * @param feature The feature disabled by its minimum CLI version.
   */
  private notifyUserFeatureWasDisabled(feature: Feature): void {
    if (featuresNotifiedForMinimumVersion.has(feature)) {
      return;
    }
    featuresNotifiedForMinimumVersion.add(feature);

    const config = this.getFeatureConfig(feature);
    this.logger.info(
      config.minimumVersionNotMetMessage ??
        `Feature ${feature} is disabled because it requires CodeQL CLI version ${config.minimumVersion} or later.`,
    );
  }

  /**
   * Checks an explicit environment disable first, then CLI requirements, then
   * an explicit environment enable. An environment enable cannot bypass a CLI
   * requirement.
   *
   * @param feature The feature to check.
   * @param codeql The CodeQL instance used to check any CLI requirements.
   * @returns The local result, or `undefined` if the configured value is needed.
   * @throws {Error} If the feature has a CLI requirement and `codeql` is missing.
   */
  private async getOfflineEnablementReason(
    feature: Feature,
    codeql?: CodeQL,
  ): Promise<FeatureEnablementReason | undefined> {
    const config = this.getFeatureConfig(feature);

    if (!codeql && config.minimumVersion) {
      throw new Error(
        `Internal error: A minimum version is specified for feature ${feature}, but no instance of CodeQL was provided.`,
      );
    }
    if (!codeql && config.toolsFeature) {
      throw new Error(
        `Internal error: A required tools feature is specified for feature ${feature}, but no instance of CodeQL was provided.`,
      );
    }

    const envVar = (process.env[config.envVar] || "").toLocaleLowerCase();

    // Do not use this feature if user explicitly disables it via an environment variable.
    if (envVar === "false") {
      this.logger.debug(
        `Feature ${feature} is disabled via the environment variable ${config.envVar}.`,
      );
      return FeatureEnablementReason.DisabledByEnvironment;
    }

    // Never use this feature if the CLI version explicitly can't support it.
    const minimumVersion = config.minimumVersion;
    if (codeql && minimumVersion) {
      if (!(await codeql.isVersionAtLeast(minimumVersion))) {
        return FeatureEnablementReason.MinimumCliVersionNotMet;
      } else {
        this.logger.debug(
          `CodeQL CLI version ${
            (await codeql.getVersion()).version
          } is newer than the minimum ` +
            `version ${minimumVersion} for feature ${feature}.`,
        );
      }
    }
    const toolsFeature = config.toolsFeature;
    if (codeql && toolsFeature) {
      if (!(await codeql.supportsFeature(toolsFeature))) {
        this.logger.debug(
          `Feature ${feature} is disabled because the CodeQL CLI version does not support the ` +
            `required tools feature ${toolsFeature}.`,
        );
        return FeatureEnablementReason.RequiredToolsFeatureNotSupported;
      } else {
        this.logger.debug(
          `CodeQL CLI version ${
            (await codeql.getVersion()).version
          } supports the required tools feature ${toolsFeature} for feature ${feature}.`,
        );
      }
    }

    // Use this feature if user explicitly enables it via an environment variable.
    if (envVar === "true") {
      this.logger.debug(
        `Feature ${feature} is enabled via the environment variable ${config.envVar}.`,
      );
      return FeatureEnablementReason.Enabled;
    }

    return undefined;
  }

  /**
   * Falls back to the configured default when local checks do not decide enablement.
   *
   * @param feature The feature to check.
   * @returns The enablement result based on the configured default.
   */
  protected async getConfiguredEnablementReason(
    feature: Feature,
  ): Promise<FeatureEnablementReason> {
    const config = this.getFeatureConfig(feature);
    const defaultValue = config.defaultValue;
    this.logger.debug(
      `Feature ${feature} is ${
        defaultValue ? "enabled" : "disabled"
      } due to its default value.`,
    );
    return defaultValue
      ? FeatureEnablementReason.Enabled
      : FeatureEnablementReason.DisabledByDefault;
  }
}

/**
 * Determines the enablement status of a number of features.
 * If feature enablement is not able to be determined locally, a request to the
 * GitHub API is made to determine the enablement status.
 */
class Features extends OfflineFeatures {
  private gitHubFeatureFlags: GitHubFeatureFlags;

  constructor(repositoryNwo: RepositoryNwo, tempDir: string, logger: Logger) {
    super(logger);

    this.gitHubFeatureFlags = new GitHubFeatureFlags(
      repositoryNwo,
      path.join(tempDir, FEATURE_FLAGS_FILE_NAME),
      logger,
    );
  }

  async getEnabledDefaultCliVersions(
    variant: util.GitHubVariant,
  ): Promise<CodeQLDefaultVersionInfo> {
    if (supportsFeatureFlags(variant)) {
      return await this.gitHubFeatureFlags.getEnabledDefaultCliVersionsFromFlags();
    }
    return super.getEnabledDefaultCliVersions(variant);
  }

  /**
   * Uses the feature flags API value when available, or the configured default otherwise.
   *
   * @param feature The feature to check.
   * @returns The enablement result based on the API value or default.
   */
  protected async getConfiguredEnablementReason(
    feature: Feature,
  ): Promise<FeatureEnablementReason> {
    // Ask the GitHub API if the feature is enabled.
    const apiValue = await this.gitHubFeatureFlags.getValue(feature);
    if (apiValue !== undefined) {
      this.logger.debug(
        `Feature ${feature} is ${
          apiValue ? "enabled" : "disabled"
        } via the GitHub API.`,
      );
      return apiValue
        ? FeatureEnablementReason.Enabled
        : FeatureEnablementReason.DisabledByApi;
    }

    // Return the default value.
    return super.getConfiguredEnablementReason(feature);
  }
}

class GitHubFeatureFlags {
  private cachedApiResponse: GitHubFeatureFlagsApiResponse | undefined;

  // We cache whether the feature flags were accessed or not in order to accurately report whether flags were
  // incorrectly configured vs. inaccessible in our telemetry.
  private hasAccessedRemoteFeatureFlags: boolean;

  constructor(
    private readonly repositoryNwo: RepositoryNwo,
    private readonly featureFlagsFile: string,
    private readonly logger: Logger,
  ) {
    this.hasAccessedRemoteFeatureFlags = false; // Not accessed by default.
  }

  private getCliVersionFromFeatureFlag(f: string): string | undefined {
    if (
      !f.startsWith(DEFAULT_VERSION_FEATURE_FLAG_PREFIX) ||
      !f.endsWith(DEFAULT_VERSION_FEATURE_FLAG_SUFFIX)
    ) {
      return undefined;
    }
    const version = f
      .substring(
        DEFAULT_VERSION_FEATURE_FLAG_PREFIX.length,
        f.length - DEFAULT_VERSION_FEATURE_FLAG_SUFFIX.length,
      )
      .replace(/_/g, ".");

    if (!semver.valid(version)) {
      this.logger.warning(
        `Ignoring feature flag ${f} as it does not specify a valid CodeQL version.`,
      );
      return undefined;
    }
    return version;
  }

  /**
   * Returns CLI versions enabled by `default_codeql_version_*_enabled` feature
   * flags, sorted from highest to lowest. Falls back to the version pinned in
   * `defaults.json` if no such flags are enabled.
   */
  async getEnabledDefaultCliVersionsFromFlags(): Promise<CodeQLDefaultVersionInfo> {
    const response = await this.getAllFeatures();

    const sortedCliVersions = Object.entries(response)
      .map(([f, isEnabled]) =>
        isEnabled ? this.getCliVersionFromFeatureFlag(f) : undefined,
      )
      .filter((f): f is string => f !== undefined)
      .sort(semver.rcompare);

    if (sortedCliVersions.length === 0) {
      // We expect at least one default CLI version to be enabled on Dotcom at any time. However if
      // the feature flags are misconfigured, rather than crashing, we fall back to the CLI version
      // shipped with the Action in defaults.json. This has the effect of immediately rolling out
      // new CLI versions to all users running the latest Action.
      //
      // A drawback of this approach relates to the small number of users that run old versions of
      // the Action on Dotcom. As a result of this approach, if we misconfigure the feature flags
      // then these users will experience some alert churn. This is because the CLI version in the
      // defaults.json shipped with an old version of the Action is likely older than the CLI
      // version that would have been specified by the feature flags before they were misconfigured.
      this.logger.warning(
        "Feature flags do not specify a default CLI version. Falling back to the CLI version " +
          `shipped with the Action. This is ${defaults.cliVersion}.`,
      );
      const result: CodeQLDefaultVersionInfo = {
        enabledVersions: [LINKED_CODEQL_VERSION],
      };
      if (this.hasAccessedRemoteFeatureFlags) {
        result.toolsFeatureFlagsValid = false;
      }
      return result;
    }

    this.logger.debug(
      `Derived default CLI version of ${sortedCliVersions[0]} from feature flags.`,
    );
    return {
      enabledVersions: sortedCliVersions.map((cliVersion) => ({
        cliVersion,
        tagName: `codeql-bundle-v${cliVersion}`,
      })),
      toolsFeatureFlagsValid: true,
    };
  }

  async getValue(feature: Feature): Promise<boolean | undefined> {
    const response = await this.getAllFeatures();
    if (response === undefined) {
      this.logger.debug(`No feature flags API response for ${feature}.`);
      return undefined;
    }
    const features = response[feature];
    if (features === undefined) {
      this.logger.debug(`Feature '${feature}' undefined in API response.`);
      return undefined;
    }
    return !!features;
  }

  private async getAllFeatures(): Promise<GitHubFeatureFlagsApiResponse> {
    // if we have an in memory cache, use that
    if (this.cachedApiResponse !== undefined) {
      return this.cachedApiResponse;
    }

    // if a previous step has written a feature flags file to disk, use that
    const fileFlags = await this.readLocalFlags();
    if (fileFlags !== undefined) {
      this.cachedApiResponse = fileFlags;
      return fileFlags;
    }

    // if not, request flags from the server
    let remoteFlags = await this.loadApiResponse();
    if (remoteFlags === undefined) {
      remoteFlags = {};
    }

    // cache the response in memory
    this.cachedApiResponse = remoteFlags;

    // and cache them to disk so future workflow steps can use them
    await this.writeLocalFlags(remoteFlags);

    return remoteFlags;
  }

  private async readLocalFlags(): Promise<
    GitHubFeatureFlagsApiResponse | undefined
  > {
    try {
      if (fs.existsSync(this.featureFlagsFile)) {
        this.logger.debug(
          `Loading feature flags from ${this.featureFlagsFile}`,
        );
        return JSON.parse(
          fs.readFileSync(this.featureFlagsFile, "utf8"),
        ) as GitHubFeatureFlagsApiResponse;
      }
    } catch (e) {
      this.logger.warning(
        `Error reading cached feature flags file ${this.featureFlagsFile}: ${e}. Requesting from GitHub instead.`,
      );
    }
    return undefined;
  }

  private async writeLocalFlags(
    flags: GitHubFeatureFlagsApiResponse,
  ): Promise<void> {
    try {
      this.logger.debug(`Writing feature flags to ${this.featureFlagsFile}`);
      fs.writeFileSync(this.featureFlagsFile, JSON.stringify(flags));
    } catch (e) {
      this.logger.warning(
        `Error writing cached feature flags file ${this.featureFlagsFile}: ${e}.`,
      );
    }
  }

  private async loadApiResponse(): Promise<GitHubFeatureFlagsApiResponse> {
    try {
      const featuresToRequest = Object.entries(featureConfig)
        .filter(
          ([, config]) =>
            !(config satisfies FeatureConfig as FeatureConfig).legacyApi,
        )
        .map(([f]) => f);

      const FEATURES_PER_REQUEST = 25;
      const featureChunks: string[][] = [];
      while (featuresToRequest.length > 0) {
        featureChunks.push(featuresToRequest.splice(0, FEATURES_PER_REQUEST));
      }

      let remoteFlags: GitHubFeatureFlagsApiResponse = {};

      for (const chunk of featureChunks) {
        const response = await getApiClient().request(
          "GET /repos/:owner/:repo/code-scanning/codeql-action/features",
          {
            owner: this.repositoryNwo.owner,
            repo: this.repositoryNwo.repo,
            features: chunk.join(","),
          },
        );
        const chunkFlags = response.data as GitHubFeatureFlagsApiResponse;
        remoteFlags = { ...remoteFlags, ...chunkFlags };
      }

      this.logger.debug(
        "Loaded the following default values for the feature flags from the CodeQL Action API:",
      );
      for (const [feature, value] of Object.entries(remoteFlags).sort(
        ([nameA], [nameB]) => nameA.localeCompare(nameB),
      )) {
        this.logger.debug(`  ${feature}: ${value}`);
      }
      this.hasAccessedRemoteFeatureFlags = true;
      return remoteFlags;
    } catch (e) {
      const httpError = util.asHTTPError(e);
      if (httpError?.status === 403) {
        this.logger.warning(
          "This run of the CodeQL Action does not have permission to access the CodeQL Action API endpoints. " +
            "As a result, it will not be opted into any experimental features. " +
            "This could be because the Action is running on a pull request from a fork. If not, " +
            `please ensure the workflow has at least the 'security-events: read' permission. Details: ${httpError.message}`,
        );
        this.hasAccessedRemoteFeatureFlags = false;
        return {};
      } else {
        // Some features, such as `ml_powered_queries_enabled` affect the produced alerts.
        // Considering these features disabled in the event of a transient error could
        // therefore lead to alert churn. As a result, we crash if we cannot determine the value of
        // the feature.
        throw new Error(
          `Encountered an error while trying to determine feature enablement: ${e}`,
        );
      }
    }
  }
}

function supportsFeatureFlags(githubVariant: util.GitHubVariant): boolean {
  return (
    githubVariant === util.GitHubVariant.DOTCOM ||
    githubVariant === util.GitHubVariant.GHEC_DR
  );
}

/**
 * Initialises an instance of a `FeatureEnablement` implementation. The implementation used
 * is determined by the environment we are running in.
 */
export function initFeatures(
  gitHubVersion: util.GitHubVersion,
  repositoryNwo: RepositoryNwo,
  tempDir: string,
  logger: Logger,
): FeatureEnablement {
  if (!supportsFeatureFlags(gitHubVersion.type)) {
    logger.debug(
      "Not running against github.com. Using default values for all features.",
    );
    return new OfflineFeatures(logger);
  } else {
    return new Features(repositoryNwo, tempDir, logger);
  }
}
