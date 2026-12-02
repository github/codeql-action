import * as fs from "fs";
import * as path from "path";

import * as core from "@actions/core";
import test from "ava";
import * as sinon from "sinon";

import type { CodeQL } from "./codeql";
import * as configUtils from "./config-utils";
import { ReadOnlyEnv, SystemEnvVar } from "./environment";
import { BuiltInLanguage } from "./languages";
import {
  createTestConfig,
  getCodeQLForTesting,
  getTestEnv,
  makeVersionInfo,
  RecordingLogger,
  setupTests,
} from "./testing-utils";
import { ToolsFeature } from "./tools-features";
import {
  deleteTracerEnvironmentFile,
  deleteTracingScripts,
  getCombinedTracerConfig,
  getCodeQLScratchDir,
} from "./tracer-config";
import * as util from "./util";

setupTests(test);

const CODEQL_SCRATCH_DIR_STATE_KEY = "codeql-scratch-dir";
const DATABASE_LOCATION_STATE_KEY = "database-location";

function getTestConfig(tempDir: string): configUtils.Config {
  return createTestConfig({
    languages: [BuiltInLanguage.java],
    tempDir,
    dbLocation: path.resolve(tempDir, "codeql_databases"),
  });
}

async function stubCodeql(
  enabledFeatures: ToolsFeature[] = [],
): Promise<CodeQL> {
  const codeqlObject = await getCodeQLForTesting();
  sinon
    .stub(codeqlObject, "getVersion")
    .resolves(
      makeVersionInfo(
        "1.0.0",
        Object.fromEntries(enabledFeatures.map((f) => [f, true])),
      ),
    );
  sinon
    .stub(codeqlObject, "isTracedLanguage")
    .withArgs(BuiltInLanguage.java)
    .resolves(true);
  return codeqlObject;
}

test("getCombinedTracerConfig - return undefined when no languages are traced languages", async (t) => {
  const logger = new RecordingLogger();
  await util.withTmpDir(async (tmpDir) => {
    const config = getTestConfig(tmpDir);
    // No traced languages
    config.languages = [BuiltInLanguage.javascript, BuiltInLanguage.python];
    t.deepEqual(
      await getCombinedTracerConfig(logger, await stubCodeql(), config),
      undefined,
    );
  });
});

test("getCombinedTracerConfig", async (t) => {
  const logger = new RecordingLogger();
  await util.withTmpDir(async (tmpDir) => {
    const config = getTestConfig(tmpDir);

    const bundlePath = path.join(tmpDir, "bundle");
    const codeqlPlatform =
      process.platform === "win32"
        ? "win64"
        : process.platform === "darwin"
          ? "osx64"
          : "linux64";
    const startTracingEnv = {
      foo: "bar",
      CODEQL_DIST: bundlePath,
      CODEQL_PLATFORM: codeqlPlatform,
      [SystemEnvVar.CODEQL_SCRATCH_DIR]: path.join(
        tmpDir,
        "reported",
        "..",
        "cli-scratch",
      ),
    };

    const tracingEnvironmentDir = path.join(
      config.dbLocation,
      "temp",
      "tracingEnvironment",
    );
    fs.mkdirSync(tracingEnvironmentDir, { recursive: true });
    const startTracingJson = path.join(
      tracingEnvironmentDir,
      "start-tracing.json",
    );
    fs.writeFileSync(startTracingJson, JSON.stringify(startTracingEnv));

    const result = await getCombinedTracerConfig(
      logger,
      await stubCodeql(),
      config,
    );
    t.notDeepEqual(result, undefined);

    t.false(Object.prototype.hasOwnProperty.call(result?.env, "CODEQL_RUNNER"));
    if (result === undefined) {
      return;
    }
    t.is(
      getCodeQLScratchDir(new ReadOnlyEnv(result.env), config.dbLocation),
      path.resolve(startTracingEnv.CODEQL_SCRATCH_DIR),
    );
  });
});

test.serial(
  "deleteTracingScripts removes only the start and end tracing variants",
  async (t) => {
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    const dbLocation = path.resolve("codeql_databases");
    const expectedPaths = new Set([
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.json"),
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.sh"),
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.bat"),
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.ps1"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.json"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.sh"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.bat"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.ps1"),
    ]);

    await deleteTracingScripts(new RecordingLogger(), dbLocation);

    t.is(rmStub.callCount, 8);
    for (const call of rmStub.getCalls()) {
      t.true(expectedPaths.delete(String(call.args[0])));
    }
    t.is(expectedPaths.size, 0);
  },
);

test.serial(
  "deleteTracingScripts attempts both phases and warns about removal failures",
  async (t) => {
    const dbLocation = path.resolve("codeql_databases");
    const startFile = path.join(
      dbLocation,
      "temp/tracingEnvironment/start-tracing.json",
    );
    const endFile = path.join(
      dbLocation,
      "temp/tracingEnvironment/end-tracing.sh",
    );
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    rmStub.withArgs(startFile).rejects(new Error("start denied"));
    rmStub.withArgs(endFile).rejects(new Error("end denied"));

    const logger = new RecordingLogger();

    await t.notThrowsAsync(deleteTracingScripts(logger, dbLocation));

    t.is(rmStub.callCount, 8);
    t.deepEqual(
      logger.messages.map((message) => message.type),
      ["warning", "warning"],
    );
  },
);

test.serial(
  "deleteTracingScripts uses the saved database location when none is supplied",
  async (t) => {
    const dbLocation = path.resolve("saved-databases");
    sinon
      .stub(core, "getState")
      .withArgs(DATABASE_LOCATION_STATE_KEY)
      .returns(dbLocation);
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracingScripts(new RecordingLogger());

    t.is(rmStub.callCount, 8);
    t.true(
      rmStub.calledWith(
        path.join(dbLocation, "temp/tracingEnvironment/start-tracing.json"),
        { force: true },
      ),
    );
  },
);

test.serial(
  "deleteTracingScripts does nothing without a database location",
  async (t) => {
    sinon.stub(core, "getState").returns("");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracingScripts(new RecordingLogger());

    t.false(rmStub.called);
  },
);

test.serial(
  "deleteTracerEnvironmentFile tolerates a missing file",
  async (t) => {
    await util.withTmpDir(async (tmpDir) => {
      await t.notThrowsAsync(
        deleteTracerEnvironmentFile(
          new RecordingLogger(),
          createTestConfig({
            codeQLScratchDir: tmpDir,
          }),
        ),
      );
    });
  },
);

test.serial(
  "deleteTracerEnvironmentFile warns without throwing when deletion fails",
  async (t) => {
    const scratchDir = path.resolve("scratch");
    sinon.stub(fs.promises, "rm").rejects(new Error("access denied"));
    const logger = new RecordingLogger();

    await t.notThrowsAsync(
      deleteTracerEnvironmentFile(
        logger,
        createTestConfig({ codeQLScratchDir: scratchDir }),
      ),
    );

    t.deepEqual(
      logger.messages.map((message) => message.type),
      ["warning"],
    );
  },
);

test.serial(
  "deleteTracerEnvironmentFile uses the saved scratch directory when no config is supplied",
  async (t) => {
    const filePath = path.resolve("scratch", "tracer.environment");
    sinon
      .stub(core, "getState")
      .withArgs(CODEQL_SCRATCH_DIR_STATE_KEY)
      .returns(path.dirname(filePath));
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(new RecordingLogger());

    t.true(rmStub.calledOnceWithExactly(filePath, { force: true }));
  },
);

test.serial(
  "deleteTracerEnvironmentFile derives the path from the config scratch directory without reading state",
  async (t) => {
    const filePath = path.resolve("scratch", "tracer.environment");
    process.env.CODEQL_SCRATCH_DIR = path.resolve("other-scratch");
    const getStateStub = sinon.stub(core, "getState");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(
      new RecordingLogger(),
      createTestConfig({ codeQLScratchDir: path.dirname(filePath) }),
    );

    t.true(rmStub.calledOnceWithExactly(filePath, { force: true }));
    t.false(getStateStub.called);
  },
);

test.serial(
  "deleteTracerEnvironmentFile does nothing when config has no scratch directory",
  async (t) => {
    const getStateStub = sinon
      .stub(core, "getState")
      .returns(path.resolve("other-scratch", "tracer.environment"));
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(
      new RecordingLogger(),
      createTestConfig({}),
    );

    t.false(rmStub.called);
    t.false(getStateStub.called);
  },
);

test("getCodeQLScratchDir resolves a non-empty CODEQL_SCRATCH_DIR", (t) => {
  const relativeScratchDir = path.join("relative", "..", "cli-scratch");
  const env = getTestEnv({
    [SystemEnvVar.CODEQL_SCRATCH_DIR]: relativeScratchDir,
  });
  const dbLocation = path.resolve("databases");

  t.is(getCodeQLScratchDir(env, dbLocation), path.resolve(relativeScratchDir));
  t.not(getCodeQLScratchDir(env, dbLocation), path.join(dbLocation, "working"));
});

test("getCodeQLScratchDir uses the cluster working directory when CODEQL_SCRATCH_DIR is missing or blank", (t) => {
  const dbLocation = path.join("relative", "databases");
  for (const env of [
    getTestEnv(),
    getTestEnv({ [SystemEnvVar.CODEQL_SCRATCH_DIR]: "" }),
    new ReadOnlyEnv({ [SystemEnvVar.CODEQL_SCRATCH_DIR]: " \t " }),
  ]) {
    t.is(
      getCodeQLScratchDir(env, dbLocation),
      path.resolve(dbLocation, "working"),
    );
  }
});
