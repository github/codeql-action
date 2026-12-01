import * as fs from "fs";
import * as path from "path";

import * as core from "@actions/core";
import test from "ava";
import * as sinon from "sinon";

import * as actionsUtil from "./actions-util";
import { createStubCodeQL } from "./codeql";
import { EnvVar } from "./environment";
import { GitHubVariant, type GitHubVersion } from "./github";
import {
  cleanupTracerEnvironment,
  getFinalJobStatus,
  runWrapper,
} from "./init-action-post";
import { BuiltInLanguage } from "./languages";
import { JobStatus } from "./status-report";
import * as statusReport from "./status-report";
import {
  callee,
  createTestConfig,
  RecordingLogger,
  setupTests,
  setupActionsVars,
} from "./testing-utils";
import {
  getDefaultTracerEnvironmentFilePath,
  deleteTracerEnvironmentFile,
} from "./tracer-config";
import * as util from "./util";

setupTests(test);

const dotcom: GitHubVersion = { type: GitHubVariant.DOTCOM };
const TRACER_ENVIRONMENT_FILE_STATE_KEY = "tracer-environment-file";

test.serial(
  "post-init cleanup removes tracer.environment from a custom scratch directory",
  async (t) => {
    const scratchDir = path.resolve("custom-scratch");
    sinon
      .stub(core, "getState")
      .withArgs(TRACER_ENVIRONMENT_FILE_STATE_KEY)
      .returns(path.join(scratchDir, "tracer.environment"));
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await cleanupTracerEnvironment(new RecordingLogger());

    t.true(
      rmStub.calledOnceWithExactly(
        path.join(scratchDir, "tracer.environment"),
        { force: true },
      ),
    );
  },
);

test.serial(
  "post-init cleanup does not warn when analyze already removed tracer.environment",
  async (t) => {
    await util.withTmpDir(async (tmpDir) => {
      const filePath = path.join(tmpDir, "tracer.environment");
      fs.writeFileSync(filePath, "tracing");
      await deleteTracerEnvironmentFile(
        createTestConfig({ tracerEnvironmentFile: filePath }),
      );
      sinon
        .stub(core, "getState")
        .withArgs(TRACER_ENVIRONMENT_FILE_STATE_KEY)
        .returns(filePath);
      const logger = new RecordingLogger();

      await cleanupTracerEnvironment(logger);

      t.false(logger.messages.some((message) => message.type === "warning"));
    });
  },
);

test.serial(
  "post-init cleanup warns without throwing when deletion fails",
  async (t) => {
    sinon.stub(fs.promises, "rm").rejects(new Error("access denied"));
    sinon
      .stub(core, "getState")
      .withArgs(TRACER_ENVIRONMENT_FILE_STATE_KEY)
      .returns(path.resolve("custom-scratch", "tracer.environment"));
    const logger = new RecordingLogger();

    await t.notThrowsAsync(cleanupTracerEnvironment(logger));

    t.true(
      logger.messages.some(
        (message) =>
          message.type === "warning" &&
          message.message ===
            "Failed to remove tracer.environment: access denied",
      ),
    );
  },
);

test.serial(
  "post-init cleanup does nothing without a saved cleanup path",
  async (t) => {
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    sinon.stub(core, "getState").returns("");

    await cleanupTracerEnvironment(new RecordingLogger());

    t.false(rmStub.called);
  },
);

test.serial(
  "post-init cleanup uses saved state even without a config or exported scratch directory",
  async (t) => {
    const codeql = createStubCodeQL({ isTracedLanguage: async () => true });
    const saveStateStub = sinon.stub(core, "saveState");
    await util.withTmpDir(async (tmpDir) => {
      process.env.CODEQL_SCRATCH_DIR = path.join(tmpDir, "scratch");
      const filePath = path.join(
        process.env.CODEQL_SCRATCH_DIR,
        "tracer.environment",
      );
      await getDefaultTracerEnvironmentFilePath(
        codeql,
        createTestConfig({
          dbLocation: tmpDir,
          languages: [BuiltInLanguage.go],
        }),
      );
      t.true(
        saveStateStub.calledOnceWithExactly(
          TRACER_ENVIRONMENT_FILE_STATE_KEY,
          filePath,
        ),
      );
      delete process.env.CODEQL_SCRATCH_DIR;
      sinon
        .stub(core, "getState")
        .withArgs(TRACER_ENVIRONMENT_FILE_STATE_KEY)
        .returns(filePath);
      const rmStub = sinon.stub(fs.promises, "rm").resolves();
      try {
        await cleanupTracerEnvironment(new RecordingLogger());
        t.true(rmStub.calledOnceWithExactly(filePath, { force: true }));
      } finally {
        rmStub.restore();
      }
    });
  },
);

test.serial(
  "post-init cleanup runs before setup failure and leaves status reporting intact",
  async (t) => {
    const filePath = path.resolve("custom-scratch", "tracer.environment");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    sinon
      .stub(core, "getState")
      .withArgs(TRACER_ENVIRONMENT_FILE_STATE_KEY)
      .returns(filePath);
    const restoreStub = sinon
      .stub(actionsUtil, "restoreInputs")
      .throws(new Error("setup failed"));
    const setFailedStub = sinon.stub(core, "setFailed");
    const reportStub = sinon
      .stub(statusReport, "createStatusReportBase")
      .resolves(undefined);
    sinon.stub(util, "checkDiskUsage").resolves(undefined);
    setupActionsVars(path.resolve("temp"), path.resolve("tools"));

    await runWrapper();

    t.true(rmStub.calledOnceWithExactly(filePath, { force: true }));
    t.true(rmStub.calledBefore(restoreStub));
    t.true(setFailedStub.calledOnceWith("setup failed"));
    t.true(reportStub.calledOnce);
  },
);

test("getFinalJobStatus reports a cancelled job status when the job was cancelled after init completed", async (t) => {
  await callee(getFinalJobStatus)
    .withArgs(createTestConfig({}), "cancelled", dotcom)
    .passes(t.is, JobStatus.CancelledStatus);
});

test("getFinalJobStatus reports a cancelled job status when the job was cancelled before init completed", async (t) => {
  await callee(getFinalJobStatus)
    .withArgs(undefined, "cancelled", dotcom)
    .passes(t.is, JobStatus.CancelledStatus);
});

test("getFinalJobStatus reports a cancelled job status on GitHub Enterprise Cloud with data residency", async (t) => {
  await callee(getFinalJobStatus)
    .withArgs(createTestConfig({}), "cancelled", {
      type: GitHubVariant.GHEC_DR,
    })
    .passes(t.is, JobStatus.CancelledStatus);
});

test("getFinalJobStatus reports success when the job was cancelled after analyze completed", async (t) => {
  await callee(getFinalJobStatus)
    .withEnv((env) => {
      env.set(EnvVar.ANALYZE_DID_COMPLETE_SUCCESSFULLY, "true");
    })
    .withArgs(createTestConfig({}), "cancelled", dotcom)
    .passes(t.is, JobStatus.SuccessStatus);
});

test("getFinalJobStatus reports the error from a CodeQL Action step when the job was cancelled afterwards", async (t) => {
  await callee(getFinalJobStatus)
    .withEnv((env) => {
      env.set(EnvVar.JOB_STATUS, JobStatus.FailureStatus);
    })
    .withArgs(createTestConfig({}), "cancelled", dotcom)
    .passes(t.is, JobStatus.FailureStatus);
});

test("getFinalJobStatus reports a configuration error when a step outside the CodeQL Action failed", async (t) => {
  await callee(getFinalJobStatus)
    .withArgs(createTestConfig({}), "failure", dotcom)
    .passes(t.is, JobStatus.ConfigErrorStatus);
});

test("getFinalJobStatus doesn't report a cancelled job status on GitHub Enterprise Server", async (t) => {
  const ghes: GitHubVersion = {
    type: GitHubVariant.GHES,
    version: "3.23.0",
  };
  await callee(getFinalJobStatus)
    .withArgs(createTestConfig({}), "cancelled", ghes)
    .passes(t.is, JobStatus.ConfigErrorStatus);
  await callee(getFinalJobStatus)
    .withArgs(undefined, "cancelled", ghes)
    .passes(t.is, JobStatus.UnknownStatus);
});
