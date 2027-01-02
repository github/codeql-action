import * as fs from "fs";
import * as path from "path";

import * as actionsCache from "@actions/cache";
import * as cacheUtils from "@actions/cache/lib/internal/cacheUtils";
import * as tar from "@actions/cache/lib/internal/tar";
import test from "ava";
import * as sinon from "sinon";

import * as actionsUtil from "../actions-util";
import * as apiClient from "../api-client";
import type { ResolveDatabaseOutput } from "../codeql";
import * as environment from "../environment";
import * as gitUtils from "../git-utils";
import { BuiltInLanguage } from "../languages";
import {
  createTestConfig,
  makeMacro,
  mockCodeQLVersion,
  RecordingLogger,
  setupTests,
} from "../testing-utils";
import * as utils from "../util";
import { withTmpDir } from "../util";

import {
  downloadOverlayBaseDatabaseFromCache,
  getCachePaths,
  getCacheRestoreKeyPrefix,
  getCacheSaveKey,
  getCodeQlVersionsForOverlayBaseDatabases,
} from "./caching";
import { OverlayDatabaseMode } from "./overlay-database-mode";

setupTests(test);

interface DownloadOverlayBaseDatabaseTestCase {
  overlayDatabaseMode: OverlayDatabaseMode;
  useOverlayDatabaseCaching: boolean;
  isInTestMode: boolean;
  restoreCacheResult: string | undefined | Error;
  prefixOnlyRestoreKeys: boolean;
  hasBaseDatabaseOidsFile: boolean;
  tryGetFolderBytesSucceeds: boolean;
  codeQLVersion: string;
  resolveDatabaseOutput: ResolveDatabaseOutput | Error;
}

const defaultDownloadTestCase: DownloadOverlayBaseDatabaseTestCase = {
  overlayDatabaseMode: OverlayDatabaseMode.Overlay,
  useOverlayDatabaseCaching: true,
  isInTestMode: false,
  restoreCacheResult: "cache-key",
  prefixOnlyRestoreKeys: false,
  hasBaseDatabaseOidsFile: true,
  tryGetFolderBytesSucceeds: true,
  codeQLVersion: "2.20.5",
  resolveDatabaseOutput: { overlayBaseSpecifier: "20250626:XXX" },
};

const testDownloadOverlayBaseDatabaseFromCache = makeMacro({
  exec: async (
    t,
    partialTestCase: Partial<DownloadOverlayBaseDatabaseTestCase>,
    expectDownloadSuccess: boolean,
  ) => {
    await withTmpDir(async (tmpDir) => {
      const dbLocation = path.join(tmpDir, "db");
      await fs.promises.mkdir(dbLocation, { recursive: true });

      const logger = new RecordingLogger();
      const testCase = { ...defaultDownloadTestCase, ...partialTestCase };
      const config = createTestConfig({
        dbLocation,
        languages: [BuiltInLanguage.java],
      });

      config.overlayDatabaseMode = testCase.overlayDatabaseMode;
      config.useOverlayDatabaseCaching = testCase.useOverlayDatabaseCaching;

      if (testCase.hasBaseDatabaseOidsFile) {
        const baseDatabaseOidsFile = path.join(
          dbLocation,
          "base-database-oids.json",
        );
        await fs.promises.writeFile(baseDatabaseOidsFile, JSON.stringify({}));
      }

      sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");

      sinon.stub(environment, "isInTestMode").returns(testCase.isInTestMode);

      const restoreCacheStub = sinon.stub(actionsCache, "restoreCache");
      if (testCase.prefixOnlyRestoreKeys) {
        const restoreKeyPrefix = await getCacheRestoreKeyPrefix(
          config,
          testCase.codeQLVersion,
        );
        const savedKey = `${restoreKeyPrefix}abc123-12345-1`;
        // Some cache backends match the primary key exactly and only use
        // prefix matching for explicit restore keys (see issue #4202).
        restoreCacheStub.callsFake((_paths, key, restoreKeys) =>
          Promise.resolve(
            key === savedKey ||
              restoreKeys?.some((prefix) => savedKey.startsWith(prefix))
              ? savedKey
              : undefined,
          ),
        );
      } else if (testCase.restoreCacheResult instanceof Error) {
        restoreCacheStub.rejects(testCase.restoreCacheResult);
      } else {
        restoreCacheStub.resolves(testCase.restoreCacheResult);
      }

      sinon
        .stub(utils, "tryGetFolderBytes")
        .resolves(testCase.tryGetFolderBytesSucceeds ? 1024 * 1024 : undefined);

      const codeql = mockCodeQLVersion(testCase.codeQLVersion);

      if (testCase.resolveDatabaseOutput instanceof Error) {
        sinon
          .stub(codeql, "resolveDatabase")
          .rejects(testCase.resolveDatabaseOutput);
      } else {
        sinon
          .stub(codeql, "resolveDatabase")
          .resolves(testCase.resolveDatabaseOutput);
      }

      const result = await downloadOverlayBaseDatabaseFromCache(
        codeql,
        config,
        logger,
      );

      if (expectDownloadSuccess) {
        t.truthy(result);
        t.deepEqual(restoreCacheStub.firstCall.args[0], getCachePaths(config));
        if (testCase.prefixOnlyRestoreKeys) {
          const restoreKeyPrefix = await getCacheRestoreKeyPrefix(
            config,
            testCase.codeQLVersion,
          );
          t.deepEqual(restoreCacheStub.firstCall.args.slice(1, 3), [
            restoreKeyPrefix,
            [restoreKeyPrefix],
          ]);
        }
      } else {
        t.is(result, undefined);
      }
    });
  },
  title: (title) => `downloadOverlayBaseDatabaseFromCache: ${title}`,
});

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns stats when successful",
  {},
  true,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "restores on backends that prefix-match only explicit restore keys",
  { prefixOnlyRestoreKeys: true },
  true,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when mode is OverlayDatabaseMode.OverlayBase",
  {
    overlayDatabaseMode: OverlayDatabaseMode.OverlayBase,
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when mode is OverlayDatabaseMode.None",
  {
    overlayDatabaseMode: OverlayDatabaseMode.None,
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when caching is disabled",
  {
    useOverlayDatabaseCaching: false,
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined in test mode",
  {
    isInTestMode: true,
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when cache miss",
  {
    restoreCacheResult: undefined,
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when download fails",
  {
    restoreCacheResult: new Error("Download failed"),
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when downloaded database is invalid",
  {
    hasBaseDatabaseOidsFile: false,
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when downloaded database doesn't have an overlayBaseSpecifier",
  {
    resolveDatabaseOutput: {},
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when resolving database metadata fails",
  {
    resolveDatabaseOutput: new Error("Failed to resolve database metadata"),
  },
  false,
);

testDownloadOverlayBaseDatabaseFromCache.serial(
  "returns undefined when filesystem error occurs",
  {
    tryGetFolderBytesSucceeds: false,
  },
  false,
);

test.serial(
  "getCachePaths caches only configured databases without log, temp, and working directories",
  async (t) => {
    await withTmpDir(async (tmpDir) => {
      process.env["GITHUB_WORKSPACE"] = tmpDir;
      const dbLocation = path.join(tmpDir, "db");
      const files = [
        "base-database-oids.json",
        "stray.txt",
        "unrelated/data.txt",
        "python/codeql-database.yml",
        "log/cluster.log",
        "temp/tracingEnvironment/start-tracing.json",
        "working/tracer.environment",
        "java/codeql-database.yml",
        "java/db-java/default/ffe.db",
        "java/src.zip",
        "java/log/java.log",
        "java/temp/cache.tmp",
        "java/working/lock",
        "javascript/codeql-database.yml",
        "javascript/log/javascript.log",
        "javascript/temp/cache.tmp",
        "javascript/working/lock",
      ];
      for (const file of files) {
        const fullPath = path.join(dbLocation, file);
        await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.promises.writeFile(fullPath, "{}");
      }

      const patterns = getCachePaths(
        createTestConfig({
          dbLocation,
          languages: [BuiltInLanguage.java, BuiltInLanguage.javascript],
        }),
      );
      const resolvedPaths = await cacheUtils.resolvePaths(patterns);
      const archiveFolder = path.join(tmpDir, "archive");
      await fs.promises.mkdir(archiveFolder, { recursive: true });
      const compressionMethod = await cacheUtils.getCompressionMethod();
      const archiveFile = path.join(
        archiveFolder,
        cacheUtils.getCacheFileName(compressionMethod),
      );
      await tar.createTar(archiveFolder, resolvedPaths, compressionMethod);

      await fs.promises.rm(dbLocation, { recursive: true, force: true });
      await tar.extractTar(archiveFile, compressionMethod);

      const entries = await fs.promises.readdir(dbLocation, {
        recursive: true,
      });
      t.deepEqual(
        entries.map((entry) => entry.split(path.sep).join("/")).sort(),
        [
          "base-database-oids.json",
          "java",
          "java/codeql-database.yml",
          "java/db-java",
          "java/db-java/default",
          "java/db-java/default/ffe.db",
          "java/src.zip",
          "javascript",
          "javascript/codeql-database.yml",
        ],
      );
    });
  },
);

test.serial("getCachePaths sorts languages without mutating config", (t) => {
  const dbLocation = path.join("/tmp", "db");
  const config = createTestConfig({
    dbLocation,
    languages: [BuiltInLanguage.javascript, BuiltInLanguage.java],
  });

  const pathsFromUnsorted = getCachePaths(config);
  const pathsFromSorted = getCachePaths(
    createTestConfig({
      dbLocation,
      languages: [BuiltInLanguage.java, BuiltInLanguage.javascript],
    }),
  );

  t.deepEqual(pathsFromUnsorted, pathsFromSorted);
  t.deepEqual(config.languages, [
    BuiltInLanguage.javascript,
    BuiltInLanguage.java,
  ]);
});

test.serial(
  "getCachePaths keeps a relative db-location independent of the working directory",
  (t) => {
    const config = createTestConfig({
      dbLocation: "dbs",
      languages: [BuiltInLanguage.javascript],
    });
    const workspaceA = path.resolve("/workspace-a");
    const workspaceB = path.resolve("/workspace-b");
    const cwdStub = sinon.stub(process, "cwd");
    try {
      cwdStub.returns(workspaceA);
      const pathsA = getCachePaths(config);
      cwdStub.returns(workspaceB);
      const pathsB = getCachePaths(config);

      t.deepEqual(pathsA, pathsB);
      t.true(pathsA.every((p) => !path.isAbsolute(p.replace(/^!/, ""))));
    } finally {
      cwdStub.restore();
    }
  },
);

test.serial("overlay-base database cache keys remain stable", async (t) => {
  const logger = new RecordingLogger();
  const config = createTestConfig({ languages: ["python", "javascript"] });
  const codeQlVersion = "2.23.0";
  const commitOid = "abc123def456";

  sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
  sinon.stub(gitUtils, "getCommitOid").resolves(commitOid);
  sinon.stub(actionsUtil, "getWorkflowRunID").returns(12345);
  sinon.stub(actionsUtil, "getWorkflowRunAttempt").returns(1);

  const saveKey = await getCacheSaveKey(
    config,
    codeQlVersion,
    "checkout-path",
    logger,
  );
  const expectedSaveKey =
    "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-2.23.0-abc123def456-12345-1";
  t.is(
    saveKey,
    expectedSaveKey,
    "Cache save key changed unexpectedly. " +
      "This may indicate breaking changes in the cache key generation logic.",
  );

  const restoreKeyPrefix = await getCacheRestoreKeyPrefix(
    config,
    codeQlVersion,
  );
  const expectedRestoreKeyPrefix =
    "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-2.23.0-";
  t.is(
    restoreKeyPrefix,
    expectedRestoreKeyPrefix,
    "Cache restore key prefix changed unexpectedly. " +
      "This may indicate breaking changes in the cache key generation logic.",
  );

  t.true(
    saveKey.startsWith(restoreKeyPrefix),
    `Expected save key "${saveKey}" to start with restore key prefix "${restoreKeyPrefix}"`,
  );
});

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases returns unique versions sorted latest first",
  async (t) => {
    const logger = new RecordingLogger();

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    sinon.stub(apiClient, "listActionsCaches").resolves([
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-2.23.0-abc123-1-1",
      },
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-2.24.1-def456-2-1",
      },
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-2.23.0-ghi789-3-1",
      },
    ]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["javascript", "python"],
      logger,
    );
    t.deepEqual(result, ["2.24.1", "2.23.0"]);
  },
);

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases returns empty list when no caches exist",
  async (t) => {
    const logger = new RecordingLogger();

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    sinon.stub(apiClient, "listActionsCaches").resolves([]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["python"],
      logger,
    );
    t.deepEqual(result, []);
  },
);

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases returns empty list when cache keys are unparseable",
  async (t) => {
    const logger = new RecordingLogger();

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    sinon.stub(apiClient, "listActionsCaches").resolves([
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-python-malformed",
      },
      { key: undefined },
    ]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["python"],
      logger,
    );
    t.deepEqual(result, []);
  },
);

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases returns the single version when only one cache exists",
  async (t) => {
    const logger = new RecordingLogger();

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    sinon.stub(apiClient, "listActionsCaches").resolves([
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-cpp-2.25.0-abc123-1-1",
      },
    ]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["cpp"],
      logger,
    );
    t.deepEqual(result, ["2.25.0"]);
  },
);

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases resolves language aliases",
  async (t) => {
    const logger = new RecordingLogger();
    // The alias `c++` should be resolved to "cpp" and match cache entries keyed with "cpp"

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    sinon.stub(apiClient, "listActionsCaches").resolves([
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-cpp-2.25.0-abc123-1-1",
      },
    ]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["c++"],
      logger,
    );
    t.deepEqual(result, ["2.25.0"]);
  },
);

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases de-duplicates resolved language aliases",
  async (t) => {
    const logger = new RecordingLogger();

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    const listActionsCachesStub = sinon
      .stub(apiClient, "listActionsCaches")
      .resolves([
        {
          key: "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-2.25.0-abc123-1-1",
        },
      ]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["javascript", "typescript", "Python", "python"],
      logger,
    );
    t.deepEqual(result, ["2.25.0"]);
    sinon.assert.calledOnceWithExactly(
      listActionsCachesStub,
      "codeql-overlay-base-database-2-c5666c509a2d9895-javascript_python-",
    );
  },
);

test.serial(
  "getCodeQlVersionsForOverlayBaseDatabases ignores nightly versions with build metadata",
  async (t) => {
    const logger = new RecordingLogger();

    sinon.stub(apiClient, "getAutomationID").resolves("test-automation-id/");
    sinon.stub(apiClient, "listActionsCaches").resolves([
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-python-2.25.0-abc123-1-1",
      },
      {
        // Nightly release with semver build metadata; should be ignored.
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-python-2.26.0+202604211234-def456-2-1",
      },
      {
        key: "codeql-overlay-base-database-2-c5666c509a2d9895-python-2.24.0-ghi789-3-1",
      },
    ]);

    const result = await getCodeQlVersionsForOverlayBaseDatabases(
      ["python"],
      logger,
    );
    t.deepEqual(result, ["2.25.0", "2.24.0"]);
  },
);
