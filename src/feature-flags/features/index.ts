import type { ToolsFeature } from "../../tools-features";

import { abortUnsupportedTracedAnalysis } from "./abort-unsupported-traced-analysis";
import { allowMergeConfigFiles } from "./allow-merge-config-files";
import { allowMultipleAnalysisKinds } from "./allow-multiple-analysis-kinds";
import { checkUnsupportedTracedAnalysis } from "./check-unsupported-traced-analysis";
import { configFileRepositoryProperty } from "./config-file-repository-property";
import { cppDependencyInstallation } from "./cpp-dependency-installation";
import { csharpCacheBuildModeNone } from "./csharp-cache-build-mode-none";
import { csharpNewCacheKey } from "./csharp-new-cache-key";
import { debugArtifacts } from "./debug-artifacts";
import { diffInformedQueries } from "./diff-informed-queries";
import { disableCsharpBuildless } from "./disable-csharp-buildless";
import { disableJavaBuildlessEnabled } from "./disable-java-buildless-enabled";
import { disableKotlinAnalysisEnabled } from "./disable-kotlin-analysis-enabled";
import { exportDiagnosticsEnabled } from "./export-diagnostics-enabled";
import { forceJGit } from "./force-jgit";
import { forceNightly } from "./force-nightly";
import { ignoreGeneratedFiles } from "./ignore-generated-files";
import { javaNetworkDebugging } from "./java-network-debugging";
import { overlayAnalysis } from "./overlay-analysis";
import { overlayAnalysisCodeScanningCpp } from "./overlay-analysis-code-scanning-cpp";
import { overlayAnalysisCodeScanningCsharp } from "./overlay-analysis-code-scanning-csharp";
import { overlayAnalysisCodeScanningGo } from "./overlay-analysis-code-scanning-go";
import { overlayAnalysisCodeScanningJava } from "./overlay-analysis-code-scanning-java";
import { overlayAnalysisCodeScanningJavascript } from "./overlay-analysis-code-scanning-javascript";
import { overlayAnalysisCodeScanningPython } from "./overlay-analysis-code-scanning-python";
import { overlayAnalysisCodeScanningRuby } from "./overlay-analysis-code-scanning-ruby";
import { overlayAnalysisCpp } from "./overlay-analysis-cpp";
import { overlayAnalysisCsharp } from "./overlay-analysis-csharp";
import { overlayAnalysisGo } from "./overlay-analysis-go";
import { overlayAnalysisJava } from "./overlay-analysis-java";
import { overlayAnalysisJavascript } from "./overlay-analysis-javascript";
import { overlayAnalysisMinDisk10Gb } from "./overlay-analysis-min-disk-10-gb";
import { overlayAnalysisMinDisk11Gb } from "./overlay-analysis-min-disk-11-gb";
import { overlayAnalysisMinDisk12Gb } from "./overlay-analysis-min-disk-12-gb";
import { overlayAnalysisMinDisk13Gb } from "./overlay-analysis-min-disk-13-gb";
import { overlayAnalysisMinDisk8Gb } from "./overlay-analysis-min-disk-8-gb";
import { overlayAnalysisMinDisk9Gb } from "./overlay-analysis-min-disk-9-gb";
import { overlayAnalysisPython } from "./overlay-analysis-python";
import { overlayAnalysisRuby } from "./overlay-analysis-ruby";
import { overlayAnalysisSkipResourceChecks } from "./overlay-analysis-skip-resource-checks";
import { overlayAnalysisStatusCheck } from "./overlay-analysis-status-check";
import { overlayAnalysisStatusSave } from "./overlay-analysis-status-save";
import { proxyApiRequests } from "./proxy-api-requests";
import { qaTelemetryEnabled } from "./qa-telemetry-enabled";
import { skipFileCoverageOnPrs } from "./skip-file-coverage-on-prs";
import { startProxyUseFeaturesRelease } from "./start-proxy-use-features-release";
import { toolsRepositoryProperty } from "./tools-repository-property";
import { uploadOverlayDbToApi } from "./upload-overlay-db-to-api";
import { validateDbConfig } from "./validate-db-config";

export type { FeatureConfig } from "./definition";

// Keep the existing request order: the feature flags API is queried in chunks.
export const featureDefinitions = [
  allowMergeConfigFiles,
  allowMultipleAnalysisKinds,
  checkUnsupportedTracedAnalysis,
  configFileRepositoryProperty,
  cppDependencyInstallation,
  csharpCacheBuildModeNone,
  csharpNewCacheKey,
  debugArtifacts,
  diffInformedQueries,
  disableCsharpBuildless,
  disableJavaBuildlessEnabled,
  disableKotlinAnalysisEnabled,
  exportDiagnosticsEnabled,
  forceJGit,
  forceNightly,
  ignoreGeneratedFiles,
  javaNetworkDebugging,
  overlayAnalysis,
  // Per-language overlay feature flags. Only languages that are GA or in staff-ship have flags here.
  overlayAnalysisCodeScanningCpp,
  overlayAnalysisCodeScanningCsharp,
  overlayAnalysisCodeScanningGo,
  overlayAnalysisCodeScanningJava,
  overlayAnalysisCodeScanningJavascript,
  overlayAnalysisCodeScanningPython,
  overlayAnalysisCodeScanningRuby,
  overlayAnalysisCpp,
  overlayAnalysisCsharp,
  overlayAnalysisGo,
  overlayAnalysisJava,
  overlayAnalysisJavascript,
  overlayAnalysisPython,
  overlayAnalysisRuby,
  overlayAnalysisMinDisk8Gb,
  overlayAnalysisMinDisk9Gb,
  overlayAnalysisMinDisk10Gb,
  overlayAnalysisMinDisk11Gb,
  overlayAnalysisMinDisk12Gb,
  overlayAnalysisMinDisk13Gb,
  overlayAnalysisStatusCheck,
  overlayAnalysisStatusSave,
  overlayAnalysisSkipResourceChecks,
  qaTelemetryEnabled,
  proxyApiRequests,
  skipFileCoverageOnPrs,
  startProxyUseFeaturesRelease,
  abortUnsupportedTracedAnalysis,
  toolsRepositoryProperty,
  uploadOverlayDbToApi,
  validateDbConfig,
] as const;

type Definition = (typeof featureDefinitions)[number];

/** Features as named by the GitHub API endpoint. */
export const Feature = Object.fromEntries(
  featureDefinitions.map(({ key, apiName }) => [key, apiName]),
) as { readonly [D in Definition as D["key"]]: D["apiName"] };

export type Feature = Definition["apiName"];

export const featureConfig = Object.fromEntries(
  featureDefinitions.map(({ apiName, config }) => [apiName, config]),
) as { [D in Definition as D["apiName"]]: D["config"] };

/** A feature whose enablement does not depend on the version of the CodeQL CLI. */
export type FeatureWithoutCLI = {
  [D in Definition as D["apiName"]]: D extends
    | { requiresCLI: true }
    | { config: { minimumVersion: string } }
    | { config: { toolsFeature: ToolsFeature } }
    ? never
    : D["apiName"];
}[Feature];
