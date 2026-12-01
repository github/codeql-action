import * as fs from "fs";
import * as path from "path";

import * as core from "@actions/core";
import test from "ava";
import * as sinon from "sinon";

import type { CodeQL } from "./codeql";
import * as configUtils from "./config-utils";
import { BuiltInLanguage } from "./languages";
import {
  createTestConfig,
  getCodeQLForTesting,
  makeVersionInfo,
  RecordingLogger,
  setupTests,
} from "./testing-utils";
import { ToolsFeature } from "./tools-features";
import {
  getDefaultTracerEnvironmentFilePath,
  getActualTracerEnvironmentFilePath,
  deleteTracerEnvironmentFile,
  deleteTracingFiles,
  getCombinedTracerConfig,
} from "./tracer-config";
import * as util from "./util";

setupTests(test);

const TRACER_ENVIRONMENT_FILE_STATE_KEY = "tracer-environment-file";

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
  });
});

test.serial(
  "deleteTracingFiles removes only the four start-tracing variants",
  async (t) => {
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    const dbLocation = path.resolve("codeql_databases");
    const expectedPaths = new Set([
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.json"),
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.sh"),
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.bat"),
      path.join(dbLocation, "temp/tracingEnvironment/start-tracing.ps1"),
    ]);

    await deleteTracingFiles(dbLocation, "start");

    t.is(rmStub.callCount, 4);
    for (const call of rmStub.getCalls()) {
      t.true(expectedPaths.delete(String(call.args[0])));
    }
    t.is(expectedPaths.size, 0);
  },
);

test.serial(
  "deleteTracingFiles removes only the four end-tracing variants",
  async (t) => {
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    const dbLocation = path.resolve("codeql_databases");
    const expectedPaths = new Set([
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.json"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.sh"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.bat"),
      path.join(dbLocation, "temp/tracingEnvironment/end-tracing.ps1"),
    ]);

    await deleteTracingFiles(dbLocation, "end");

    t.is(rmStub.callCount, 4);
    for (const call of rmStub.getCalls()) {
      t.true(expectedPaths.delete(String(call.args[0])));
    }
    t.is(expectedPaths.size, 0);
  },
);

test.serial(
  "deleteTracerEnvironmentFile tolerates a missing file",
  async (t) => {
    await util.withTmpDir(async (tmpDir) => {
      await t.notThrowsAsync(
        deleteTracerEnvironmentFile(
          createTestConfig({
            tracerEnvironmentFile: path.join(tmpDir, "tracer.environment"),
          }),
        ),
      );
    });
  },
);

test.serial(
  "deleteTracerEnvironmentFile uses the saved path when no config is supplied",
  async (t) => {
    const filePath = path.resolve("scratch", "tracer.environment");
    sinon
      .stub(core, "getState")
      .withArgs(TRACER_ENVIRONMENT_FILE_STATE_KEY)
      .returns(filePath);
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile();

    t.true(rmStub.calledOnceWithExactly(filePath, { force: true }));
  },
);

test.serial(
  "deleteTracerEnvironmentFile uses the config path without reading state",
  async (t) => {
    const filePath = path.resolve("scratch", "tracer.environment");
    const getStateStub = sinon.stub(core, "getState");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(
      createTestConfig({ tracerEnvironmentFile: filePath }),
    );

    t.true(rmStub.calledOnceWithExactly(filePath, { force: true }));
    t.false(getStateStub.called);
  },
);

test.serial(
  "deleteTracerEnvironmentFile does nothing when config has no cleanup path",
  async (t) => {
    const getStateStub = sinon
      .stub(core, "getState")
      .returns(path.resolve("other-scratch", "tracer.environment"));
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(createTestConfig({}));

    t.false(rmStub.called);
    t.false(getStateStub.called);
  },
);

test.serial(
  "getDefaultTracerEnvironmentFilePath saves the default path before init can fail",
  async (t) => {
    delete process.env.CODEQL_SCRATCH_DIR;
    const saveStateStub = sinon.stub(core, "saveState");
    await util.withTmpDir(async (tmpDir) => {
      const filePath = path.join(
        tmpDir,
        "codeql_databases",
        "working",
        "tracer.environment",
      );

      const claimed = await getDefaultTracerEnvironmentFilePath(
        await stubCodeql(),
        getTestConfig(tmpDir),
      );

      t.is(claimed, filePath);
      t.true(
        saveStateStub.calledOnceWithExactly(
          TRACER_ENVIRONMENT_FILE_STATE_KEY,
          filePath,
        ),
      );
    });
  },
);

test.serial(
  "getDefaultTracerEnvironmentFilePath skips configs without indirect tracing",
  async (t) => {
    const saveStateStub = sinon.stub(core, "saveState");
    const codeql = await stubCodeql();
    const config = getTestConfig(path.resolve("codeql"));
    config.languages = [BuiltInLanguage.javascript];
    t.is(await getDefaultTracerEnvironmentFilePath(codeql, config), undefined);
    config.languages = [BuiltInLanguage.java];
    config.buildMode = util.BuildMode.None;
    t.is(await getDefaultTracerEnvironmentFilePath(codeql, config), undefined);
    config.buildMode = util.BuildMode.Autobuild;
    t.is(await getDefaultTracerEnvironmentFilePath(codeql, config), undefined);

    t.false(saveStateStub.called);
  },
);

test.serial(
  "getDefaultTracerEnvironmentFilePath claims a file that already exists",
  async (t) => {
    const saveStateStub = sinon.stub(core, "saveState");
    await util.withTmpDir(async (tmpDir) => {
      process.env.CODEQL_SCRATCH_DIR = tmpDir;
      const filePath = path.join(tmpDir, "tracer.environment");
      fs.writeFileSync(filePath, "existing");

      const claimed = await getDefaultTracerEnvironmentFilePath(
        await stubCodeql(),
        getTestConfig(tmpDir),
      );

      t.is(claimed, filePath);
      t.true(
        saveStateStub.calledOnceWithExactly(
          TRACER_ENVIRONMENT_FILE_STATE_KEY,
          filePath,
        ),
      );
    });
  },
);

test.serial(
  "getActualTracerEnvironmentFilePath keeps a claim matching the CLI scratch directory",
  (t) => {
    const scratchDir = path.resolve("scratch");
    const claimed = path.join(scratchDir, "tracer.environment");
    const saveStateStub = sinon.stub(core, "saveState");

    t.is(
      getActualTracerEnvironmentFilePath(claimed, {
        env: { CODEQL_SCRATCH_DIR: scratchDir },
      }),
      claimed,
    );
    t.false(saveStateStub.called);
  },
);

test.serial(
  "getActualTracerEnvironmentFilePath records the CLI's path when it differs from the claim",
  (t) => {
    const saveStateStub = sinon.stub(core, "saveState");
    const actualFile = path.resolve("actual", "tracer.environment");

    t.is(
      getActualTracerEnvironmentFilePath(
        path.resolve("expected", "tracer.environment"),
        { env: { CODEQL_SCRATCH_DIR: path.resolve("actual") } },
      ),
      actualFile,
    );
    t.true(
      saveStateStub.calledOnceWithExactly(
        TRACER_ENVIRONMENT_FILE_STATE_KEY,
        actualFile,
      ),
    );
  },
);
