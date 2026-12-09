import * as core from "@actions/core";

import type { Config } from "../config-utils";
import type { BuiltInLanguage } from "../languages";
import type { Logger } from "../logging";
import {
  ActionName,
  createStatusReportBase,
  getActionsStatus,
  sendStatusReport,
  type StatusReportBase,
} from "../status-report";
import * as util from "../util";

/** Additional status report data from `start-proxy`. */
export interface StartProxyStatus {
  proxy_version: string;
}

/** The type of successful status reports from `start-proxy`. */
type StartProxySuccessReport = StatusReportBase & {
  start_proxy: StartProxyStatus;
};

/**
 * Sends a status report for the `start-proxy` action indicating a successful outcome.
 *
 * @param startedAt When the action was started.
 * @param config The configuration used.
 * @param registry_types The types of registries that are configured.
 * @param status Status information.
 * @param logger The logger to use.
 */
export async function sendSuccessStatusReport(
  startedAt: Date,
  config: Partial<Config>,
  registry_types: string[],
  status: StartProxyStatus,
  logger: Logger,
) {
  const statusReportBase = await createStatusReportBase(
    ActionName.StartProxy,
    "success",
    startedAt,
    config,
    await util.checkDiskUsage(logger),
    logger,
  );
  if (statusReportBase !== undefined) {
    const statusReport: StartProxySuccessReport = {
      ...statusReportBase,
      registry_types: registry_types.sort().join(","),
      start_proxy: status,
    };
    await sendStatusReport(statusReport);
  }
}

/**
 * Enumerates specific error types for which we have corresponding error messages that
 * are safe to include in status reports.
 */
export enum StartProxyErrorType {
  DownloadFailed,
  ExtractionFailed,
  CacheFailed,
}

/**
 * @returns The error message corresponding to the error type.
 */
export function getStartProxyErrorMessage(
  errorType: StartProxyErrorType,
): string {
  switch (errorType) {
    case StartProxyErrorType.DownloadFailed:
      return "Failed to download proxy archive.";
    case StartProxyErrorType.ExtractionFailed:
      return "Failed to extract proxy archive.";
    case StartProxyErrorType.CacheFailed:
      return "Failed to add proxy to toolcache";
  }
}

/**
 * We want to avoid accidentally leaking secrets that may be contained in exception
 * messages in the `start-proxy` action. Consequently, we don't report the messages
 * of arbitrary exceptions. This type of error ensures that the message is one from
 * `StartProxyErrorType` and therefore safe to include in a status report.
 */
export class StartProxyError extends Error {
  public readonly errorType: StartProxyErrorType;
  public readonly isConfigurationError: boolean;

  constructor(
    errorType: StartProxyErrorType,
    isConfigurationError: boolean = false,
  ) {
    super();
    this.errorType = errorType;
    this.isConfigurationError = isConfigurationError;
  }

  override get message() {
    return getStartProxyErrorMessage(this.errorType);
  }
}

/**
 * A {@link StartProxyError} that is treated like a {@link util.ConfigurationError}
 * for telemetry, in that the reported `status` is not set to `failure`.
 */
export class StartProxyConfigurationError extends StartProxyError {
  constructor(errorType: StartProxyErrorType) {
    super(errorType, true);
  }
}

/**
 * Returns an {@link Error} for `error` that can safely be reported in a status report,
 * i.e. that does not contain sensitive information.
 *
 * @param error The error for which to construct a safe {@link Error}.
 */
export function getSafeError(error: Error): Error {
  // If the error is a `StartProxyError`, resolve the error type to the corresponding
  // error message.
  if (error instanceof StartProxyError) {
    const safeMessage = getStartProxyErrorMessage(error.errorType);

    if (error.isConfigurationError) {
      return new util.ConfigurationError(safeMessage);
    } else {
      return new Error(safeMessage);
    }
  }

  // Otherwise, omit the actual error message. Maintain the error type if the
  // original error was a `ConfigurationError`.
  const safeMessage = `Error from start-proxy Action omitted (${error.constructor.name}).`;

  if (error instanceof util.ConfigurationError) {
    return new util.ConfigurationError(safeMessage);
  }
  return new Error(safeMessage);
}

/**
 * Sends a status report for the `start-proxy` action indicating a failure.
 *
 * @param logger The logger to use.
 * @param startedAt When the action was started.
 * @param language The language provided as input, if any.
 * @param unwrappedError The exception that was thrown.
 */
export async function sendFailedStatusReport(
  logger: Logger,
  startedAt: Date,
  language: BuiltInLanguage | undefined,
  unwrappedError: unknown,
) {
  const error = util.wrapError(unwrappedError);
  core.setFailed(`start-proxy action failed: ${error.message}`);

  // To avoid the possibility of leaking sensitive information into the telemetry,
  // we don't include arbitrary error messages. Instead, `getSafeError` will
  // return a generic message that includes the type of the error, unless it can decide
  // that the message is safe to include.
  const safeError = getSafeError(error);
  const errorStatusReportBase = await createStatusReportBase(
    ActionName.StartProxy,
    getActionsStatus(safeError),
    startedAt,
    {
      languages: language === undefined ? undefined : [language],
    },
    await util.checkDiskUsage(logger),
    logger,
    safeError.message,
  );
  if (errorStatusReportBase !== undefined) {
    await sendStatusReport(errorStatusReportBase);
  }
}
