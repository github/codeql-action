import * as fs from "fs";
import * as path from "path";

import * as core from "@actions/core";
import test from "ava";
import * as sinon from "sinon";

import type { CodeQL } from "./codeql";
import * as configUtils from "./config-utils";
import { EnvVar, ReadOnlyEnv } from "./environment";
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
  deleteTracerEnvironmentFile,
  deleteTracingScripts,
  getCombinedTracerConfig,
  saveStateForTracerCleanup,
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
  "saveStateForTracerCleanup saves the database location even without a scratch directory",
  (t) => {
    const saveStateStub = sinon.stub(core, "saveState");
    const dbLocation = path.resolve("databases");

    saveStateForTracerCleanup(
      new ReadOnlyEnv({}),
      createTestConfig({ dbLocation }),
    );

    t.deepEqual(saveStateStub.args, [
      [DATABASE_LOCATION_STATE_KEY, dbLocation],
      [CODEQL_SCRATCH_DIR_STATE_KEY, undefined],
    ]);
  },
);

test.serial(
  "saveStateForTracerCleanup preserves the predicted path until the CLI reports a nonblank replacement",
  (t) => {
    const saveStateStub = sinon.stub(core, "saveState");
    const dbLocation = path.resolve("databases");
    const config = createTestConfig({ dbLocation });
    for (const [reported, expected] of [
      ["scratch", "scratch"],
      [undefined, "scratch"],
      ["   ", "scratch"],
      ["cli-scratch", "cli-scratch"],
    ] as const) {
      saveStateStub.resetHistory();
      saveStateForTracerCleanup(
        new ReadOnlyEnv({ [EnvVar.CODEQL_SCRATCH_DIR]: reported }),
        config,
      );
      t.is(config.codeQLScratchDir, path.resolve(expected));
      t.deepEqual(saveStateStub.args, [
        [DATABASE_LOCATION_STATE_KEY, dbLocation],
        [CODEQL_SCRATCH_DIR_STATE_KEY, path.resolve(expected)],
      ]);
    }
  },
);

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
  "deleteTracerEnvironmentFile tolerates missing files without warning",
  async (t) => {
    await util.withTmpDir(async (tmpDir) => {
      const logger = new RecordingLogger();
      await deleteTracerEnvironmentFile(logger, {
        dbLocation: tmpDir,
        codeQLScratchDir: tmpDir,
      });
      t.false(logger.messages.some((message) => message.type === "warning"));
    });
  },
);

test.serial(
  "deleteTracerEnvironmentFile warns and continues when scratch directory deletion fails",
  async (t) => {
    const scratchDir = path.resolve("scratch");
    const dbLocation = path.resolve("databases");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();
    rmStub
      .withArgs(path.join(scratchDir, "tracer.environment"))
      .rejects(new Error("access denied"));
    const logger = new RecordingLogger();

    await t.notThrowsAsync(
      deleteTracerEnvironmentFile(logger, {
        dbLocation,
        codeQLScratchDir: scratchDir,
      }),
    );

    t.deepEqual(
      logger.messages.map((message) => message.type),
      ["warning"],
    );
    t.true(
      rmStub.calledWithExactly(
        path.join(dbLocation, "working", "tracer.environment"),
        { force: true },
      ),
    );
  },
);

test.serial(
  "deleteTracerEnvironmentFile uses both saved directories when no config is supplied",
  async (t) => {
    const filePath = path.resolve("scratch", "tracer.environment");
    const dbLocation = path.resolve("databases");
    const getStateStub = sinon.stub(core, "getState").returns("");
    getStateStub
      .withArgs(CODEQL_SCRATCH_DIR_STATE_KEY)
      .returns(path.dirname(filePath));
    getStateStub.withArgs(DATABASE_LOCATION_STATE_KEY).returns(dbLocation);
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(new RecordingLogger());

    t.deepEqual(rmStub.args, [
      [filePath, { force: true }],
      [path.join(dbLocation, "working", "tracer.environment"), { force: true }],
    ]);
  },
);

test.serial(
  "deleteTracerEnvironmentFile derives both paths from config without reading state",
  async (t) => {
    const filePath = path.resolve("scratch", "tracer.environment");
    const dbLocation = path.resolve("databases");
    process.env.CODEQL_SCRATCH_DIR = path.resolve("other-scratch");
    const getStateStub = sinon.stub(core, "getState");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(new RecordingLogger(), {
      dbLocation,
      codeQLScratchDir: path.dirname(filePath),
    });

    t.deepEqual(rmStub.args, [
      [filePath, { force: true }],
      [path.join(dbLocation, "working", "tracer.environment"), { force: true }],
    ]);
    t.false(getStateStub.called);
  },
);

test.serial(
  "deleteTracerEnvironmentFile uses the saved scratch directory alongside the configured database location",
  async (t) => {
    const scratchDir = path.resolve("saved-scratch");
    sinon
      .stub(core, "getState")
      .withArgs(CODEQL_SCRATCH_DIR_STATE_KEY)
      .returns(scratchDir);
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    const dbLocation = path.resolve("databases");
    await deleteTracerEnvironmentFile(new RecordingLogger(), { dbLocation });

    t.deepEqual(rmStub.args, [
      [path.join(scratchDir, "tracer.environment"), { force: true }],
      [path.join(dbLocation, "working", "tracer.environment"), { force: true }],
    ]);
  },
);

test.serial(
  "deleteTracerEnvironmentFile removes a shared scratch and working path only once",
  async (t) => {
    const dbLocation = path.resolve("databases");
    const scratchDir = path.join(dbLocation, "working");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(new RecordingLogger(), {
      dbLocation,
      codeQLScratchDir: scratchDir,
    });

    t.true(
      rmStub.calledOnceWithExactly(
        path.join(scratchDir, "tracer.environment"),
        { force: true },
      ),
    );
  },
);

test.serial(
  "deleteTracerEnvironmentFile does nothing without saved locations",
  async (t) => {
    sinon.stub(core, "getState").returns("");
    const rmStub = sinon.stub(fs.promises, "rm").resolves();

    await deleteTracerEnvironmentFile(new RecordingLogger());

    t.false(rmStub.called);
  },
);

test.serial(
  "deleteTracerEnvironmentFile removes both files without deleting their directories",
  async (t) => {
    await util.withTmpDir(async (tmpDir) => {
      const scratchDir = path.join(tmpDir, "scratch");
      const dbLocation = path.join(tmpDir, "databases");
      const workingDir = path.join(dbLocation, "working");
      for (const dir of [scratchDir, workingDir]) {
        await fs.promises.mkdir(dir, { recursive: true });
        await fs.promises.writeFile(path.join(dir, "tracer.environment"), "");
      }

      await deleteTracerEnvironmentFile(new RecordingLogger(), {
        dbLocation,
        codeQLScratchDir: scratchDir,
      });

      for (const dir of [scratchDir, workingDir]) {
        t.deepEqual(await fs.promises.readdir(dir), []);
      }
    });
  },
);
