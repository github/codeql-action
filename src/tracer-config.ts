import * as fs from "fs";
import * as path from "path";

import * as core from "@actions/core";

import type { ActionState } from "./action-common";
import { type CodeQL } from "./codeql";
import type { ActionConfig } from "./config/action-config";
import { type Config } from "./config-utils";
import { EnvVar, ReadOnlyEnv } from "./environment";
import { Logger } from "./logging";
import { asyncSome, BuildMode, getErrorMessage } from "./util";

export type TracerConfig = {
  env: ReadOnlyEnv;
};

/**
 * Identifies the GitHub Actions state entry that carries the CODEQL_SCRATCH_DIR value from init to
 * init post.
 */
const CODEQL_SCRATCH_DIR_STATE_KEY = "codeql-scratch-dir";

/**
 * Identifies the GitHub Actions state entry that carries the database cluster location from init to
 * init post.
 */
const DATABASE_LOCATION_STATE_KEY = "database-location";

/**
 * Updates the configured scratch directory when the environment supplies one, then saves
 * the cleanup locations in GitHub Actions state for the init post step.
 */
export function saveStateForTracerCleanup(
  env: ReadOnlyEnv,
  config: Config,
): void {
  const scratchDir = env.getOptional(EnvVar.CODEQL_SCRATCH_DIR);
  if (scratchDir !== undefined) {
    config.codeQLScratchDir = path.resolve(scratchDir);
  }

  core.saveState(DATABASE_LOCATION_STATE_KEY, config.dbLocation);
  core.saveState(CODEQL_SCRATCH_DIR_STATE_KEY, config.codeQLScratchDir);
}

export async function shouldEnableIndirectTracing(
  codeql: CodeQL,
  config: Config,
): Promise<boolean> {
  // We don't need to trace build mode none, or languages which unconditionally don't need tracing.
  if (config.buildMode === BuildMode.None) {
    return false;
  }

  // If the CLI supports `trace-command` with a `--build-mode`, we'll use direct tracing instead of
  // indirect tracing.
  if (config.buildMode === BuildMode.Autobuild) {
    return false;
  }

  // Otherwise, use direct tracing if any of the languages need to be traced.
  return asyncSome(config.languages, (l) => codeql.isTracedLanguage(l));
}

/**
 * Delete variables as specified by the end-tracing script
 *
 * WARNING: This does not _really_ end tracing, as the tracer will restore its
 * critical environment variables and it'll still be active for all processes
 * launched from this build step.
 *
 * However, it will stop tracing for all steps past the current build step.
 *
 * On success, exports `DID_END_TRACING` so that later steps don't try to end
 * tracing again.
 */
export async function endTracingForCluster(
  action: ActionState<["Env", "Logger"]>,
  codeql: CodeQL,
  config: Config,
): Promise<void> {
  if (!(await shouldEnableIndirectTracing(codeql, config))) return;

  action.logger.info(
    "Unsetting build tracing environment variables. Subsequent steps of this job will not be traced.",
  );

  const envVariablesFile = path.resolve(
    config.dbLocation,
    "temp/tracingEnvironment/end-tracing.json",
  );
  if (!fs.existsSync(envVariablesFile)) {
    throw new Error(
      `Environment file for ending tracing not found: ${envVariablesFile}`,
    );
  }
  try {
    const endTracingEnvVariables: Map<string, string | null> = JSON.parse(
      fs.readFileSync(envVariablesFile, "utf8"),
    );
    for (const [key, value] of Object.entries(endTracingEnvVariables)) {
      if (value !== null) {
        process.env[key] = value;
      } else {
        delete process.env[key];
      }
    }
  } catch (e) {
    throw new Error(
      `Failed to parse file containing end tracing environment variables: ${e}`,
    );
  }
  action.env.export(EnvVar.DID_END_TRACING, "true");
}

async function getTracerConfigForCluster(
  logger: Logger,
  config: Config,
): Promise<TracerConfig> {
  const filePath = path.resolve(
    config.dbLocation,
    "temp/tracingEnvironment/start-tracing.json",
  );
  try {
    const tracingEnvVariables: Record<string, string> = JSON.parse(
      fs.readFileSync(filePath, "utf8"),
    );
    return {
      env: new ReadOnlyEnv(tracingEnvVariables),
    };
  } catch (err) {
    logger.error(
      `Failed to parse tracing environment from '${filePath}': ${getErrorMessage(err)}`,
    );
    throw new Error(`Failed to parse tracing environment from '${filePath}'.`);
  }
}

export async function getCombinedTracerConfig(
  logger: Logger,
  codeql: CodeQL,
  config: Config,
): Promise<TracerConfig | undefined> {
  if (!(await shouldEnableIndirectTracing(codeql, config))) {
    return undefined;
  }

  return await getTracerConfigForCluster(logger, config);
}

/**
 * Removes the `{start,end}-tracing.{json,sh,bat,ps1}` files from the database cluster.
 */
export async function deleteTracingScripts(
  logger: Logger,
  dbLocation?: string,
): Promise<void> {
  const location = dbLocation ?? core.getState(DATABASE_LOCATION_STATE_KEY);
  if (!location) {
    return;
  }

  // Ensure that this remains synchronised with the files written by `writeEnvironmentSettingScripts` in the CLI.
  for (const phase of ["start", "end"]) {
    for (const extension of ["json", "sh", "bat", "ps1"]) {
      const filePath = path.join(
        location,
        "temp",
        "tracingEnvironment",
        `${phase}-tracing.${extension}`,
      );
      try {
        await fs.promises.rm(filePath, { force: true });
      } catch (error) {
        logger.warning(
          `Failed to remove ${filePath}: ${getErrorMessage(error)}`,
        );
      }
    }
  }
}

/**
 * Removes `tracer.environment` from `$CODEQL_SCRATCH_DIR` and the cluster
 * `working/` directory.
 */
export async function deleteTracerEnvironmentFile(
  logger: Logger,
  config?: ActionConfig<"codeQLScratchDir" | "dbLocation">,
): Promise<void> {
  const scratchDir =
    config?.codeQLScratchDir ?? core.getState(CODEQL_SCRATCH_DIR_STATE_KEY);
  const dbLocation =
    config?.dbLocation ?? core.getState(DATABASE_LOCATION_STATE_KEY);
  const scratchFile =
    scratchDir && path.resolve(scratchDir, "tracer.environment");
  if (scratchFile) {
    try {
      await fs.promises.rm(scratchFile, { force: true });
    } catch (error) {
      logger.warning(
        `Failed to remove ${scratchFile}: ${getErrorMessage(error)}`,
      );
    }
  }

  const workingFile =
    dbLocation && path.resolve(dbLocation, "working", "tracer.environment");
  if (workingFile && workingFile !== scratchFile) {
    try {
      await fs.promises.rm(workingFile, { force: true });
    } catch (error) {
      logger.warning(
        `Failed to remove ${workingFile}: ${getErrorMessage(error)}`,
      );
    }
  }
}
