import fs from "fs";
import path from "path";

import * as cache from "@actions/cache";
import * as yaml from "js-yaml";

import { ActionState, type Logger } from "../action-common";
import { AnalysisKind } from "../analyses";
import * as api from "../api-client";
import { createCacheKeyHash, hashForCacheKey } from "../caching-utils";
import * as errorMessages from "../error-messages";
import { Feature } from "../feature-flags";
import {
  RepositoryProperties,
  RepositoryPropertyName,
} from "../feature-flags/properties";
import { isAnalyzingDefaultBranch } from "../git-utils";
import { ConfigurationError, getErrorMessage } from "../util";

import { parseUserConfig, type UserConfigWithMetadata } from "./db-config";
import { parseRemoteFileAddress } from "./remote-file";

/**
 * The prefix that can be specified to indicate that a path should be treated as a local file address.
 */
export const LOCAL_PATH_PREFIX = "./";

/**
 * The prefix that can be specified to indicate that a path should be treated as a remote file address.
 * The new remote file address format must start with either an owner or repository name. Both
 * are restricted to ASCII characters, '.', and '-'. The prefix chosen here does not interfere with
 * those (since it contains an `=`) and is _unlikely_ (but not impossible) to appear in a local file path.
 */
export const REMOTE_PATH_PREFIX = "remote=";

/** The cache key prefix used for cached remote configuration files. */
export const REMOTE_CONFIG_CACHE_PREFIX = "codeql-remote-config";

/**
 * Gets the value that is configured for the configuration file, if any.
 */
export async function getConfigFileInput(
  {
    logger,
    actions,
    features,
  }: ActionState<["Logger", "Actions", "FeatureFlags"]>,
  repositoryProperties: Partial<RepositoryProperties>,
  analysisKinds: AnalysisKind[] | undefined,
): Promise<string | undefined> {
  const input = actions.getOptionalInput("config-file");

  if (input !== undefined) {
    logger.info(`Using configuration file input from workflow: ${input}`);
    return input;
  }

  const propertyValue =
    repositoryProperties[RepositoryPropertyName.CONFIG_FILE];

  // Only allow the repository property to be used for standard Code Scanning analyses,
  // since we don't currently support some customisation options for Code Quality.
  // We don't expect customisations for Risk Assessments either.
  const analysisKindSupported =
    analysisKinds === undefined ||
    (analysisKinds.includes(AnalysisKind.CodeScanning) &&
      analysisKinds.length === 1);

  if (propertyValue !== undefined && propertyValue.trim().length > 0) {
    // Only use the repository property value if the FF is enabled.
    const useRepositoryProperty = await features.getValue(
      Feature.ConfigFileRepositoryProperty,
    );

    if (analysisKindSupported && useRepositoryProperty) {
      logger.info(
        `Using configuration file input from repository property: ${propertyValue}`,
      );
      return propertyValue;
    } else if (!analysisKindSupported) {
      logger.info(
        "Ignoring configuration file input from repository property, because it is unsupported for the current analysis kind.",
      );
    } else {
      logger.info(
        "Ignoring configuration file input from repository property, because the corresponding feature flag is disabled.",
      );
    }
  }

  return undefined;
}

/**
 * Attempts to fetch a `UserConfig` from a remote `address`.
 *
 * @param actionState The current Action state.
 * @param configFile The remote address of the configuration file.
 * @param apiDetails Information about how to connect to the API.
 *
 * @returns The {@link UserConfigWithMetadata}, if it could be fetched and parsed successfully.
 */
export async function getRemoteConfig(
  actionState: ActionState<["Base", "Logger", "Env", "FeatureFlags"]>,
  repositoryProperties: RepositoryProperties,
  tempDir: string,
  configFile: string,
  apiDetails: api.GitHubApiCombinedDetails,
): Promise<UserConfigWithMetadata> {
  const address = await parseRemoteFileAddress(actionState, configFile);

  const validateConfig = await actionState.features.getValue(
    Feature.ValidateDbConfig,
  );
  const shouldRestoreFromCache = await actionState.features.getValue(
    Feature.CacheRemoteConfigurationFiles,
  );
  if (shouldRestoreFromCache) {
    const fileContents = await restoreRemoteConfigFile(
      actionState,
      tempDir,
      configFile,
      repositoryProperties[RepositoryPropertyName.CONFIG_FILE_CACHE],
    );

    if (fileContents !== undefined) {
      const config = parseUserConfig(
        actionState.logger,
        `cached=${configFile}`,
        fileContents,
        validateConfig,
      );

      return { config, source: "remote", address: configFile, fromCache: true };
    } else {
      actionState.logger.debug(
        "No cached remote configuration file was restored, continuing to fetch it from the source.",
      );
    }
  }

  const shouldProxyRequest = await actionState.features.getValue(
    Feature.ProxyApiRequests,
  );
  const proxy = shouldProxyRequest
    ? api.getRegistryProxy(actionState)
    : undefined;

  const response = await api
    .getApiClientWithExternalAuth(apiDetails, proxy)
    .rest.repos.getContent({
      owner: address.owner,
      repo: address.repo,
      path: address.path,
      ref: address.ref,
    });

  let fileContents: string;
  if ("content" in response.data && response.data.content !== undefined) {
    fileContents = response.data.content;
  } else if (Array.isArray(response.data)) {
    throw new ConfigurationError(
      errorMessages.getConfigFileDirectoryGivenMessage(configFile),
    );
  } else {
    throw new ConfigurationError(
      errorMessages.getConfigFileFormatInvalidMessage(configFile),
    );
  }

  const config = parseUserConfig(
    actionState.logger,
    configFile,
    Buffer.from(fileContents, "base64").toString("binary"),
    validateConfig,
  );

  return { config, source: "remote", address: configFile };
}

/**
 * Gets the cache key base value for remote configuration file caches.
 */
export function getRemoteConfigCacheKeyBase(
  action: ActionState<["Base"]>,
): string {
  return `${REMOTE_CONFIG_CACHE_PREFIX}-${action.platform}`;
}

/** Gets the path used to store remote configuration files for cache store/restore operations. */
export function getTempRemoteConfigFilePath(tempDir: string): string {
  return path.join(tempDir, "codeql-remote-configuration-file.yml");
}

/**
 * Tries to parse {@link maxCacheAgeConfig} as a positive number, indicating the number of hours
 * that remote configuration file caches should be valid for.
 *
 * If unsuccessful, logs the reason why using {@link logger} and {@link what} as context
 * in the log message.
 */
export function getMaxCacheAgeInHours(
  logger: Logger,
  what: "restoring a cached" | "caching a",
  maxCacheAgeConfig: string | undefined,
): number | undefined {
  if (maxCacheAgeConfig === undefined) {
    logger.debug(
      `Not ${what} remote configuration file, because no maximum age is configured.`,
    );
    return undefined;
  }

  // Try to parse the configured value as a number. Don't use the cache if it is not valid.
  const maxAgeInHours = Number.parseInt(maxCacheAgeConfig, 10);
  if (
    maxCacheAgeConfig.match(/^\d+$/) === null ||
    Number.isNaN(maxAgeInHours) ||
    maxAgeInHours < 0
  ) {
    logger.warning([
      `Not ${what} remote configuration file, because the value configured for the`,
      `'${RepositoryPropertyName.CONFIG_FILE_CACHE}' repository property is invalid.`,
      `Expected a non-negative number, but got: ${maxCacheAgeConfig}`,
    ]);
    return undefined;
  }

  // If the configured value is exactly zero, then this explicitly turns the cache off.
  if (maxAgeInHours === 0) {
    logger.info(
      `Not ${what} remote configuration file, because the cache TTL is set to 0.`,
    );
    return undefined;
  }

  return maxAgeInHours;
}

/** An hour in ms. */
export const HOUR_MS = 60 * 60 * 1000;

/**
 * Caches {@link userConfigFromInput} if it was obtained from a remote configuration file.
 *
 * If {@link userConfigFromInput} was merged from a remote configuration file, the part obtained from
 * the remote configuration file is cached.
 *
 * @param tempDir The temporary directory to use.
 * @param userConfigFromInput The {@link UserConfigWithMetadata} to potentially cache.
 */
export async function cacheRemoteConfigFile(
  action: ActionState<["Base", "ReadOnlyEnv", "Logger"]>,
  tempDir: string,
  userConfigFromInput: UserConfigWithMetadata,
  maxCacheAgeConfig: string | undefined,
) {
  // Try to obtain the cache TTL in hours from `maxCacheAgeConfig`.
  // Do not try to save a cache if no value can be obtained.
  const maxAgeInHours = getMaxCacheAgeInHours(
    action.logger,
    "caching a",
    maxCacheAgeConfig,
  );
  if (maxAgeInHours === undefined) {
    return;
  }

  // Don't create caches if we are not analysing the default branch, since they can't be shared with the entire repo.
  if (!(await isAnalyzingDefaultBranch(action.env, undefined))) {
    action.logger.debug(
      "Not caching remote configuration file, because we are not analyzing the default branch.",
    );
    return;
  }

  // Determine the user config that may have come from a remote configuration file.
  // If `source` is "merged", then the `fromConfigFile` property may hold a
  // remote configuration file. Otherwise, it would be `userConfigFromInput`.
  const relevantUserConfig =
    userConfigFromInput.source === "merged"
      ? userConfigFromInput.fromConfigFile
      : userConfigFromInput;

  // Only proceed if the user configuration came from a remote file.
  if (relevantUserConfig.source !== "remote") {
    action.logger.debug(
      `Not caching user configuration from source '${relevantUserConfig.source}'.`,
    );
    return;
  }

  // Do not cache configurations that were restored from a cache.
  if (relevantUserConfig.fromCache) {
    action.logger.debug(
      "Not caching remote configuration file, because it was already restored from a cache.",
    );
    return;
  }

  try {
    // Compute a hash for the remote file address, so that we only restore cached configurations which
    // could have come from that remote file. We use the remote file address as provided, rather than
    // a normalised one. This means that a change to the address which resolves to an equivalent target
    // will receive a different hash here, but that is acceptable since it would be rare for that to
    // happen and the only consequence is that an existing cache will be invalidated.
    const remoteAddressHash = hashForCacheKey(relevantUserConfig.address);

    // Write the remote configuration file to disk in a stable location that we can cache / restore.
    // We generally expect that `tempDir` is stable between runs for the same workflow.
    // Rather than taking the verbatim contents of the remote configuration file, we serialise the
    // loaded configuration to YAML. This means that e.g. comment changes to the raw configuration file
    // which have no effect on the actual configuration do not invalidate the hash.
    const remoteConfigFileOnDisk = getTempRemoteConfigFilePath(tempDir);
    const userConfigAsYaml = yaml.dump(relevantUserConfig.config);
    fs.writeFileSync(remoteConfigFileOnDisk, userConfigAsYaml, "utf-8");

    // Compute a hash for the contents of the configuration file, to avoid duplicating the
    // same cache in store operations if multiple workflows try to store it. We include the
    // `maxAgeInHours` so that changes to the configuration result in a different hash.
    const contentsHash = createCacheKeyHash({
      userConfigAsYaml,
      maxAgeInHours,
    });

    // Calculate a bucket to append to the cache key. Because the cache TTL we accept may
    // be shorter than the actual cache TTL in the GHA cache, we may have to store an otherwise
    // identical cache again (to refresh the `created_at` timestamp), which would not be possible
    // unless we include a component in the cache key that will be different next time we attempt it.
    const bucket = Math.floor(Date.now() / (maxAgeInHours * HOUR_MS));

    // Try to save the cache.
    await cache.saveCache(
      [remoteConfigFileOnDisk],
      `${getRemoteConfigCacheKeyBase(action)}-${remoteAddressHash}-${contentsHash}-${bucket}`,
    );
  } catch (err) {
    action.logger.info(
      `Unable to cache remote configuration file: ${getErrorMessage(err)}.`,
    );
  }
}

/**
 * Attempts to restore a remote configuration file from the GHA cache.
 *
 * @returns The contents of the remote configuration file that was restored from a cache
 *          or `undefined` if no cache was restored.
 */
export async function restoreRemoteConfigFile(
  action: ActionState<["Base", "Logger"]>,
  tempDir: string,
  remoteFileAddress: string,
  maxCacheAgeConfig: string | undefined,
): Promise<string | undefined> {
  // Try to obtain the cache TTL in hours from `maxCacheAgeConfig`.
  // Do not try to restore a cache if no value can be obtained.
  const maxAgeInHours = getMaxCacheAgeInHours(
    action.logger,
    "restoring a cached",
    maxCacheAgeConfig,
  );
  if (maxAgeInHours === undefined) {
    return undefined;
  }

  try {
    const now = new Date();

    // Compute a hash for the remote file address, so that we only restore cached configurations which
    // could have come from that remote file.
    const remoteAddressHash = hashForCacheKey(remoteFileAddress);

    const availableCaches = await api.listActionsCaches(
      `${getRemoteConfigCacheKeyBase(action)}-${remoteAddressHash}-`,
      // We pass no ref, because we want to be able to access arbitrary caches that
      // might be available to us. We only ever store caches for the default branch, so
      // they should all be accessible to us.
      undefined,
      "created_at",
    );

    if (availableCaches.length === 0) {
      action.logger.debug(
        `Received no remote configuration file cache entries from the API.`,
      );
      return undefined;
    }

    // Sort the caches by age, newest first.
    const remoteConfigFileCaches = api
      .checkedActionsCacheItems(action.logger, availableCaches)
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());

    if (remoteConfigFileCaches.length === 0) {
      action.logger.debug(
        `Found no valid configuration file cache entries among ${availableCaches.length} from the API.`,
      );
      return undefined;
    }

    action.logger.debug([
      `Found ${remoteConfigFileCaches.length} valid remote configuration file cache entries`,
      `out of ${availableCaches.length} from the API.`,
    ]);

    const remoteConfigFileCache = remoteConfigFileCaches[0];

    // Check whether the cache is older than the max allowed age.
    const cacheAge = now.getTime() - remoteConfigFileCache.created_at.getTime();
    if (cacheAge > maxAgeInHours * HOUR_MS) {
      action.logger.debug(
        `Remote configuration file cache entry '${remoteConfigFileCache.key}' (${remoteConfigFileCache.id}) is too old.`,
      );
      return undefined;
    }

    action.logger.info(
      `Attempting to restore remote configuration file from cache entry '${remoteConfigFileCache.key}' (${remoteConfigFileCache.id})...`,
    );

    const remoteConfigFileOnDisk = getTempRemoteConfigFilePath(tempDir);

    const hitKey = await cache.restoreCache(
      [remoteConfigFileOnDisk],
      remoteConfigFileCache.key,
      // We repeat the primary restore key here for compatibility with third-party systems.
      [remoteConfigFileCache.key],
    );

    // The cache may have gone away between checking the list of available caches and trying to restore it,
    // or the restore operation may have failed. Either way, we haven't restored the cache.
    if (hitKey === undefined) {
      return undefined;
    }

    if (hitKey !== remoteConfigFileCache.key) {
      action.logger.warning(
        `Unexpectedly restored a remote configuration file with key '${hitKey}' instead of '${remoteConfigFileCache.key}'.`,
      );
    }

    // Read the contents of the configuration file that was restored from the cache.
    return fs.readFileSync(remoteConfigFileOnDisk, "utf-8");
  } catch (err) {
    action.logger.info(
      `Failed to restore remote configuration file from cache: ${getErrorMessage(err)}`,
    );
    return undefined;
  }
}
