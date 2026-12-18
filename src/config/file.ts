import fs from "fs";
import path from "path";

import * as cache from "@actions/cache";
import * as yaml from "js-yaml";

import { ActionState, type Logger } from "../action-common";
import { AnalysisKind } from "../analyses";
import * as api from "../api-client";
import { hashForCacheKey } from "../caching-utils";
import * as errorMessages from "../error-messages";
import { Feature } from "../feature-flags";
import {
  RepositoryProperties,
  RepositoryPropertyName,
} from "../feature-flags/properties";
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
  actionState: ActionState<["Logger", "Env", "FeatureFlags"]>,
  configFile: string,
  apiDetails: api.GitHubApiCombinedDetails,
): Promise<UserConfigWithMetadata> {
  const address = await parseRemoteFileAddress(actionState, configFile);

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

  const validateConfig = await actionState.features.getValue(
    Feature.ValidateDbConfig,
  );
  const config = parseUserConfig(
    actionState.logger,
    configFile,
    Buffer.from(fileContents, "base64").toString("binary"),
    validateConfig,
  );

  return { config, source: "remote", address: configFile };
}

/**
 * Caches {@link userConfigFromInput} if it was obtained from a remote configuration file.
 *
 * If {@link userConfigFromInput} was merged from a remote configuration file, the part obtained from
 * the remote configuration file is cached.
 *
 * @param logger Used for logging.
 * @param tempDir The temporary directory to use.
 * @param userConfigFromInput The {@link UserConfigWithMetadata} to potentially cache.
 */
export async function cacheRemoteConfigFile(
  logger: Logger,
  tempDir: string,
  userConfigFromInput: UserConfigWithMetadata,
) {
  // Determine the user config that may have come from a remote configuration file.
  // If `source` is "merged", then the `fromConfigFile` property may hold a
  // remote configuration file. Otherwise, it would be `userConfigFromInput`.
  const relevantUserConfig =
    userConfigFromInput.source === "merged"
      ? userConfigFromInput.fromConfigFile
      : userConfigFromInput;

  // Only proceed if the user configuration came from a remote file.
  if (relevantUserConfig.source !== "remote") {
    logger.debug(
      `Not caching user configuration from source '${relevantUserConfig.source}'.`,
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
    const remoteConfigFileOnDisk = path.join(
      tempDir,
      "codeql-remote-configuration-file.yml",
    );
    const userConfigAsYaml = yaml.dump(relevantUserConfig.config);
    fs.writeFileSync(remoteConfigFileOnDisk, userConfigAsYaml, "utf-8");

    // Compute a hash for the contents of the configuration file, to avoid duplicating the
    // same cache in store operations if multiple workflows try to store it.
    const contentsHash = hashForCacheKey(userConfigAsYaml);

    // Try to save the cache.
    await cache.saveCache(
      [remoteConfigFileOnDisk],
      `${REMOTE_CONFIG_CACHE_PREFIX}-${remoteAddressHash}-${contentsHash}`,
      {},
      true,
    );
  } catch (err) {
    logger.info(
      `Unable to cache remote configuration file: ${getErrorMessage(err)}.`,
    );
  }
}
