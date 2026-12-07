import * as fs from "fs";
import * as path from "path";

import * as core from "@actions/core";

import { type CodeQL } from "./codeql";
import type { ActionConfig } from "./config/action-config";
import { type Config } from "./config-utils";
import { EnvVar, type ReadOnlyEnv } from "./environment";
import { Logger } from "./logging";
import { asyncSome, BuildMode, getErrorMessage } from "./util";

export type TracerConfig = {
  env: { [key: string]: string };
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
 * Saves the database cluster location and CodeQL scratch directory in GitHub Actions state so the
 * init post step can locate and clean up the tracing-related files.
 */
export function saveStateForTracerCleanup(
  dbLocation: string,
  scratchDir: string,
): void {
  core.saveState(DATABASE_LOCATION_STATE_KEY, dbLocation);
  core.saveState(CODEQL_SCRATCH_DIR_STATE_KEY, scratchDir);
}

/**
 * Gets the CodeQL scratch directory from the environment, defaulting to the cluster working directory.
 */
export function getCodeQLScratchDir(
  env: ReadOnlyEnv,
  dbLocation: string,
): string {
  // `env.getOptional` treats a whitespace-only value as unset, unlike the CLI.
  // The CLI could write `tracer.environment` to a whitespace-named directory,
  // which the Action would interpret to mean `CODEQL_SCRATCH_DIR` is unset, and
  // fallback to cleaning `<dbLocation>/working`, leaving the sensitive file
  // behind. We accept this mismatch because such a value is very unlikely.
  const scratchDir = env.getOptional(EnvVar.CODEQL_SCRATCH_DIR);
  if (scratchDir) {
    return path.resolve(scratchDir);
  }
  return path.resolve(dbLocation, "working");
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
 */
export async function endTracingForCluster(
  codeql: CodeQL,
  config: Config,
  logger: Logger,
): Promise<void> {
  if (!(await shouldEnableIndirectTracing(codeql, config))) return;

  logger.info(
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
    const tracingEnvVariables = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return {
      env: tracingEnvVariables,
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

/** Removes the `tracer.environment` file from the scratch directory, if one is configured. */
export async function deleteTracerEnvironmentFile(
  logger: Logger,
  config?: ActionConfig<"codeQLScratchDir">,
): Promise<void> {
  const scratchDir =
    config === undefined
      ? core.getState(CODEQL_SCRATCH_DIR_STATE_KEY)
      : config.codeQLScratchDir;
  if (scratchDir) {
    const filePath = path.resolve(scratchDir, "tracer.environment");
    try {
      await fs.promises.rm(filePath, { force: true });
    } catch (error) {
      logger.warning(`Failed to remove ${filePath}: ${getErrorMessage(error)}`);
    }
  }
}
