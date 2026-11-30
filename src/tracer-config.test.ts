import fs from "fs";
import * as path from "path";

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
  deleteTracingFiles,
  endTracingForCluster,
  getCombinedTracerConfig,
} from "./tracer-config";
import * as util from "./util";

setupTests(test);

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
  "endTracingForCluster restores the environment before deleting end-tracing files",
  async (t) => {
    const codeql = await stubCodeql();
    const dbLocation = path.resolve("codeql_databases");
    const config = getTestConfig(path.dirname(dbLocation));
    const envVariablesFile = path.join(
      dbLocation,
      "temp/tracingEnvironment/end-tracing.json",
    );
    sinon.stub(fs, "existsSync").withArgs(envVariablesFile).returns(true);
    const readStub = sinon.stub(fs, "readFileSync");
    readStub.withArgs(envVariablesFile, "utf8").returns(
      JSON.stringify({
        CODEQL_TEST_RESTORED: "original",
        CODEQL_TEST_REMOVED: null,
      }),
    );
    process.env.CODEQL_TEST_RESTORED = "tracing";
    process.env.CODEQL_TEST_REMOVED = "tracing";
    const rmStub = sinon.stub(fs.promises, "rm").callsFake(async () => {
      t.true(readStub.calledOnce);
      t.is(process.env.CODEQL_TEST_RESTORED, "original");
      t.is(process.env.CODEQL_TEST_REMOVED, undefined);
    });

    await endTracingForCluster(codeql, config, new RecordingLogger());

    t.is(rmStub.callCount, 4);
    t.true(
      rmStub.calledWith(
        path.join(dbLocation, "temp/tracingEnvironment/end-tracing.json"),
      ),
    );
  },
);

test.serial(
  "endTracingForCluster preserves end-tracing files when parsing fails",
  async (t) => {
    const codeql = await stubCodeql();
    const config = getTestConfig(path.resolve("codeql"));
    const envVariablesFile = path.join(
      config.dbLocation,
      "temp/tracingEnvironment/end-tracing.json",
    );
    sinon.stub(fs, "existsSync").withArgs(envVariablesFile).returns(true);
    sinon
      .stub(fs, "readFileSync")
      .withArgs(envVariablesFile, "utf8")
      .returns("invalid json");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await t.throwsAsync(
      endTracingForCluster(codeql, config, new RecordingLogger()),
      { message: /Failed to parse file containing end tracing/ },
    );

    t.false(rmStub.called);
  },
);
