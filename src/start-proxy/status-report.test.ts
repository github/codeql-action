import * as core from "@actions/core";
import test, { ExecutionContext } from "ava";
import sinon from "sinon";

import * as statusReport from "../status-report";
import {
  createTestConfig,
  makeMacro,
  RecordingLogger,
  setupTests,
  withRecordingLoggerAsync,
} from "../testing-utils";
import { ConfigurationError } from "../util";

import * as statusReportExports from "./status-report";

setupTests(test);

test("getSafeError - returns actual message for `StartProxyError`", (t) => {
  const error = new statusReportExports.StartProxyError(
    statusReportExports.StartProxyErrorType.DownloadFailed,
  );

  const safeError = statusReportExports.getSafeError(error);

  t.false(safeError instanceof ConfigurationError);
  t.is(
    safeError.message,
    statusReportExports.getStartProxyErrorMessage(error.errorType),
  );
});

test("getSafeError - returns `ConfigurationError`s when needed", (t) => {
  const error = new statusReportExports.StartProxyConfigurationError(
    statusReportExports.StartProxyErrorType.DownloadFailed,
  );

  const safeError = statusReportExports.getSafeError(error);

  t.true(safeError instanceof ConfigurationError);
  t.is(
    safeError.message,
    statusReportExports.getStartProxyErrorMessage(error.errorType),
  );
});

test("getSafeError - does not return message for arbitrary errors", (t) => {
  const error = new Error(
    statusReportExports.getStartProxyErrorMessage(
      statusReportExports.StartProxyErrorType.DownloadFailed,
    ),
  );

  const safeError = statusReportExports.getSafeError(error);

  t.not(safeError.message, error.message);
  t.assert(
    safeError.message.startsWith("Error from start-proxy Action omitted"),
  );
  t.assert(safeError.message.includes(error.name));
});

test.serial("sendSuccessStatusReport", async (t) => {
  const logger = new RecordingLogger();
  const now = new Date();
  const config = createTestConfig({});
  const proxy_version = "1.2.3";
  const registry_types = ["git_source", "docker_registry"];

  const createStatusReportBase = sinon.stub(
    statusReport,
    "createStatusReportBase",
  );
  createStatusReportBase.resolves({
    action_name: statusReport.ActionName.StartProxy,
  } as statusReport.StatusReportBase);

  const sendStatusReport = sinon
    .stub(statusReport, "sendStatusReport")
    .resolves();

  await statusReportExports.sendSuccessStatusReport(
    now,
    config,
    registry_types,
    { proxy_version },
    logger,
  );

  t.is(createStatusReportBase.callCount, 1);

  t.is(sendStatusReport.callCount, 1);
  t.is(sendStatusReport.args[0].length, 1);

  const arg = sendStatusReport.args[0][0];
  t.like(arg, {
    action_name: statusReport.ActionName.StartProxy,
    registry_types: "docker_registry,git_source",
    start_proxy: { proxy_version },
  });
});

const sendFailedStatusReportTest = makeMacro({
  exec: async (
    t: ExecutionContext<unknown>,
    err: Error,
    expectedMessage: string,
    expectedStatus: statusReport.ActionStatus = "failure",
  ) => {
    const now = new Date();

    // Override core.setFailed to avoid it setting the program's exit code
    sinon.stub(core, "setFailed").returns();

    const createStatusReportBase = sinon.stub(
      statusReport,
      "createStatusReportBase",
    );
    createStatusReportBase.resolves(undefined);

    await withRecordingLoggerAsync(async (logger) => {
      await statusReportExports.sendFailedStatusReport(
        logger,
        now,
        undefined,
        err,
      );

      // Check that the stub has been called exactly once, with the expected arguments,
      // but not with the message from the error.
      sinon.assert.calledOnceWithExactly(
        createStatusReportBase,
        statusReport.ActionName.StartProxy,
        expectedStatus,
        now,
        sinon.match.any,
        sinon.match.any,
        sinon.match.any,
        expectedMessage,
      );
      t.false(
        createStatusReportBase.calledWith(
          statusReport.ActionName.StartProxy,
          expectedStatus,
          now,
          sinon.match.any,
          sinon.match.any,
          sinon.match.any,
          sinon.match((msg: string) => msg.includes(err.message)),
        ),
        "createStatusReportBase was called with the error message",
      );
    });
  },

  title: (providedTitle = "") => `sendFailedStatusReport - ${providedTitle}`,
});

sendFailedStatusReportTest.serial(
  "reports generic error message for non-StartProxyError error",
  new Error("Something went wrong today"),
  "Error from start-proxy Action omitted (Error).",
);

sendFailedStatusReportTest.serial(
  "reports generic error message for non-StartProxyError error with safe error message",
  new Error(
    statusReportExports.getStartProxyErrorMessage(
      statusReportExports.StartProxyErrorType.DownloadFailed,
    ),
  ),
  "Error from start-proxy Action omitted (Error).",
);

sendFailedStatusReportTest.serial(
  "reports generic error message for ConfigurationError error",
  new ConfigurationError("Something went wrong today"),
  "Error from start-proxy Action omitted (ConfigurationError).",
  "user-error",
);
