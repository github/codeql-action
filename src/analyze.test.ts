import * as fs from "fs";
import * as path from "path";

import test from "ava";
import * as sinon from "sinon";

import { CodeQuality, CodeScanning, RiskAssessment } from "./analyses";
import {
  runQueries,
  resolveQuerySuiteAlias,
  addSarifExtension,
  diffRangeExtensionPackContents,
  determineCheckoutPath,
  runFinalize,
} from "./analyze";
import { createStubCodeQL } from "./codeql";
import { defaultSuites } from "./config/db-config";
import type { Config } from "./config-utils";
import { EnvVar } from "./environment";
import { Feature } from "./feature-flags";
import * as gitUtils from "./git-utils";
import { BuiltInLanguage } from "./languages";
import {
  setupTests,
  setupActionsVars,
  createFeatures,
  createTestConfig,
  RecordingLogger,
  callee,
} from "./testing-utils";
import * as uploadLib from "./upload-lib";
import * as util from "./util";

setupTests(test);

async function runFinalizeWithTracing(config: Config) {
  process.env[EnvVar.AUTOBUILD_DID_COMPLETE_SUCCESSFULLY] = "true";
  const rmStub = sinon.stub(fs.promises, "rm").resolves();
  sinon.stub(fs.promises, "mkdir").resolves();
  await runFinalize(
    createFeatures([]),
    path.resolve("output"),
    "",
    "",
    createStubCodeQL({
      finalizeDatabase: sinon.stub().resolves(),
      isTracedLanguage: async () => true,
    }),
    config,
    new RecordingLogger(),
  );
  return rmStub;
}

test.serial(
  "runFinalize removes the tracer.environment recorded by init",
  async (t) => {
    const initFile = path.resolve("init-scratch", "tracer.environment");
    delete process.env.CODEQL_SCRATCH_DIR;
    const rmStub = await runFinalizeWithTracing(
      createTestConfig({
        languages: [BuiltInLanguage.go],
        buildMode: util.BuildMode.Manual,
        dbLocation: path.resolve("codeql_databases"),
        tracerEnvironmentFile: initFile,
      }),
    );

    const deletion = rmStub.withArgs(initFile, { force: true });
    t.true(deletion.calledOnce);
  },
);

test.serial("runFinalize ignores a changed CODEQL_SCRATCH_DIR", async (t) => {
  const initFile = path.resolve("init-scratch", "tracer.environment");
  const changedScratchDir = path.resolve("other-scratch");
  process.env.CODEQL_SCRATCH_DIR = changedScratchDir;
  const rmStub = await runFinalizeWithTracing(
    createTestConfig({
      languages: [BuiltInLanguage.go],
      buildMode: util.BuildMode.Manual,
      dbLocation: path.resolve("codeql_databases"),
      tracerEnvironmentFile: initFile,
    }),
  );

  t.true(rmStub.calledWith(initFile, { force: true }));
  t.false(
    rmStub
      .getCalls()
      .some((call) => String(call.args[0]).startsWith(changedScratchDir)),
  );
});

test.serial(
  "runFinalize leaves tracer.environment alone when init did not track it",
  async (t) => {
    process.env.CODEQL_SCRATCH_DIR = path.resolve("caller-scratch");
    const rmStub = await runFinalizeWithTracing(
      createTestConfig({
        languages: [BuiltInLanguage.go],
        buildMode: util.BuildMode.Manual,
        dbLocation: path.resolve("codeql_databases"),
      }),
    );

    t.false(
      rmStub
        .getCalls()
        .some((call) => String(call.args[0]).endsWith("tracer.environment")),
    );
  },
);

test.serial(
  "determineCheckoutPath - logs when checkout_path is not in a work tree",
  async (t) => {
    const expectedPath = path.resolve("/checkout/path");
    const target = callee(determineCheckoutPath)
      .withActions((actions) => {
        sinon
          .stub(actions, "getRequiredInput")
          .withArgs("checkout_path")
          .returns(expectedPath);
      })
      .withArgs(createTestConfig({}));
    sinon.stub(gitUtils, "getGitRoot").resolves(undefined);

    await target
      .logs(t, "is not in the work tree of a git repository")
      .passes(t.is, expectedPath);
  },
);

test.serial(
  "determineCheckoutPath - logs when checkout_path is not a repo root",
  async (t) => {
    const expectedPath = path.resolve("/checkout/path");
    const target = callee(determineCheckoutPath)
      .withActions((actions) => {
        sinon
          .stub(actions, "getRequiredInput")
          .withArgs("checkout_path")
          .returns(expectedPath);
      })
      .withArgs(createTestConfig({}));
    sinon.stub(gitUtils, "getGitRoot").resolves("/checkout");

    await target
      .logs(t, "is not the root of the repository")
      .passes(t.is, expectedPath);
  },
);

test.serial(
  "determineCheckoutPath - logs when checkout_path is not the same as repo root in config",
  async (t) => {
    const expectedPath = path.resolve("/checkout/path");
    const target = callee(determineCheckoutPath)
      .withActions((actions) => {
        sinon
          .stub(actions, "getRequiredInput")
          .withArgs("checkout_path")
          .returns(expectedPath);
      })
      .withArgs(createTestConfig({ repositoryRoot: "/some/other/path" }));
    sinon.stub(gitUtils, "getGitRoot").resolves(expectedPath);

    await target
      .logs(t, "does not match that found by the 'codeql-action/init' step")
      .passes(t.is, expectedPath);
  },
);

test.serial(
  "determineCheckoutPath - doesn't log any of the messages when all is as expected",
  async (t) => {
    const expectedPath = path.resolve("/checkout/path");
    const target = callee(determineCheckoutPath)
      .withActions((actions) => {
        sinon
          .stub(actions, "getRequiredInput")
          .withArgs("checkout_path")
          .returns(expectedPath);
      })
      .withArgs(createTestConfig({ repositoryRoot: expectedPath }));
    sinon.stub(gitUtils, "getGitRoot").resolves(expectedPath);

    await target
      .notLogs(
        t,
        "is not in the work tree of a git repository",
        "is not the root of the repository",
        "does not match that found by the 'codeql-action/init' step",
      )
      .passes(t.is, expectedPath);
  },
);

/**
 * Checks the status report produced by the analyze Action.
 *
 * - Checks that the duration fields are populated for the correct language.
 * - Checks that the QA telemetry status report fields are populated when the QA feature flag is enabled.
 */
test.serial("status report fields", async (t) => {
  return await util.withTmpDir(async (tmpDir) => {
    setupActionsVars(tmpDir, tmpDir);

    const memoryFlag = "";
    const threadsFlag = "";
    sinon.stub(uploadLib, "validateSarifFileSchema");

    for (const language of Object.values(BuiltInLanguage)) {
      const codeql = createStubCodeQL({
        databaseRunQueries: async () => {},
        databaseInterpretResults: async (
          _db: string,
          _queriesRun: string[],
          sarifFile: string,
        ) => {
          fs.writeFileSync(
            sarifFile,
            JSON.stringify({
              runs: [
                // references a rule with the lines-of-code tag, so baseline should be injected
                {
                  tool: {
                    extensions: [
                      {
                        rules: [
                          {
                            properties: {
                              tags: ["lines-of-code"],
                            },
                          },
                        ],
                      },
                    ],
                  },
                  properties: {
                    metricResults: [
                      {
                        rule: {
                          index: 0,
                          toolComponent: {
                            index: 0,
                          },
                        },
                        value: 123,
                      },
                    ],
                  },
                },
                {},
              ],
            }),
          );
          return "";
        },
      });

      const config = createTestConfig({
        languages: [language],
        tempDir: tmpDir,
        dbLocation: path.resolve(tmpDir, "codeql_databases"),
      });
      fs.mkdirSync(util.getCodeQLDatabasePath(config, language), {
        recursive: true,
      });

      const statusReport = await runQueries(
        tmpDir,
        memoryFlag,
        threadsFlag,
        undefined,
        undefined,
        codeql,
        config,
        new RecordingLogger(),
        createFeatures([Feature.QaTelemetryEnabled]),
      );
      t.deepEqual(Object.keys(statusReport).sort(), [
        "analysis_builds_overlay_base_database",
        "analysis_is_diff_informed",
        "analysis_is_overlay",
        `analyze_builtin_queries_${language}_duration_ms`,
        "event_reports",
        `interpret_results_${language}_duration_ms`,
      ]);
      for (const eventReport of statusReport.event_reports!) {
        t.deepEqual(eventReport.event, "codeql database interpret-results");
        t.true("properties" in eventReport);
        t.true("alertCounts" in eventReport.properties!);
      }
    }
  });
});

test("resolveQuerySuiteAlias", (t) => {
  // default query suite names should resolve to something language-specific ending in `.qls`.
  for (const suite of defaultSuites) {
    const resolved = resolveQuerySuiteAlias(BuiltInLanguage.go, suite);
    t.assert(
      path.extname(resolved) === ".qls",
      "Resolved default suite doesn't end in .qls",
    );
    t.assert(
      resolved.indexOf(BuiltInLanguage.go) >= 0,
      "Resolved default suite doesn't contain language name",
    );
  }

  // other inputs should be returned unchanged
  const names = ["foo", "bar", "codeql/go-queries@1.0"];

  for (const name of names) {
    t.deepEqual(resolveQuerySuiteAlias(BuiltInLanguage.go, name), name);
  }
});

test("addSarifExtension", (t) => {
  for (const language of Object.values(BuiltInLanguage)) {
    t.deepEqual(addSarifExtension(CodeScanning, language), `${language}.sarif`);
    t.deepEqual(
      addSarifExtension(CodeQuality, language),
      `${language}.quality.sarif`,
    );
    t.is(addSarifExtension(RiskAssessment, language), `${language}.csra.sarif`);
  }
});

test("diffRangeExtensionPackContents", (t) => {
  const output = diffRangeExtensionPackContents(
    [
      {
        path: "main.js",
        startLine: 10,
        endLine: 20,
      },
    ],
    "/checkout/path",
  );

  const expected = fs.readFileSync(
    `${__dirname}/../src/testdata/pr-diff-range.yml`,
    "utf8",
  );
  t.deepEqual(output, expected);
});
