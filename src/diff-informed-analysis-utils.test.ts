import test, { ExecutionContext } from "ava";
import * as sinon from "sinon";

import * as actionsUtil from "./actions-util";
import type { PullRequestBranches } from "./actions-util";
import * as apiClient from "./api-client";
import {
  getDiffInformedAnalysisBranches,
  prepareDiffInformedAnalysis,
  exportedForTesting,
} from "./diff-informed-analysis-utils";
import { Feature, FeatureEnablement, initFeatures } from "./feature-flags";
import { parseRepositoryNwo } from "./repository";
import {
  setupTests,
  createFeatures,
  mockCodeQLVersion,
  mockFeatureFlagApiEndpoint,
  setupActionsVars,
  makeMacro,
  RecordingLogger,
} from "./testing-utils";
import { GitHubVariant, withTmpDir } from "./util";
import type { GitHubVersion } from "./util";

setupTests(test);

interface DiffInformedAnalysisTestCase {
  featureEnabled: boolean;
  gitHubVersion: GitHubVersion;
  pullRequestBranches: PullRequestBranches;
  codeQLVersion: string;
  diffInformedQueriesEnvVar?: boolean;
}

const defaultTestCase: DiffInformedAnalysisTestCase = {
  featureEnabled: true,
  gitHubVersion: {
    type: GitHubVariant.DOTCOM,
  },
  pullRequestBranches: {
    base: "main",
    head: "feature-branch",
  },
  codeQLVersion: "2.21.0",
};

const testShouldPerformDiffInformedAnalysis = makeMacro({
  exec: async (
    t: ExecutionContext,
    partialTestCase: Partial<DiffInformedAnalysisTestCase>,
    expectedResult: boolean,
  ) => {
    return await withTmpDir(async (tmpDir) => {
      setupActionsVars(tmpDir, tmpDir);

      const testCase = { ...defaultTestCase, ...partialTestCase };
      const logger = new RecordingLogger();
      const codeql = mockCodeQLVersion(testCase.codeQLVersion);

      if (testCase.diffInformedQueriesEnvVar !== undefined) {
        process.env.CODEQL_ACTION_DIFF_INFORMED_QUERIES =
          testCase.diffInformedQueriesEnvVar.toString();
      } else {
        delete process.env.CODEQL_ACTION_DIFF_INFORMED_QUERIES;
      }

      const features = initFeatures(
        testCase.gitHubVersion,
        parseRepositoryNwo("github/example"),
        tmpDir,
        logger,
      );
      mockFeatureFlagApiEndpoint(200, {
        [Feature.DiffInformedQueries]: testCase.featureEnabled,
      });

      sinon
        .stub(apiClient, "getGitHubVersion")
        .resolves(testCase.gitHubVersion);
      sinon
        .stub(actionsUtil, "getPullRequestBranches")
        .returns(testCase.pullRequestBranches);

      const branches = await getDiffInformedAnalysisBranches(
        codeql,
        features,
        logger,
      );

      t.is(branches !== undefined, expectedResult);

      delete process.env.CODEQL_ACTION_DIFF_INFORMED_QUERIES;
    });
  },
  title: (title) => `getDiffInformedAnalysisBranches: ${title}`,
});

testShouldPerformDiffInformedAnalysis.serial(
  "returns true in the default test case",
  {},
  true,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns false when feature flag is disabled from the API",
  {
    featureEnabled: false,
  },
  false,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns false when CODEQL_ACTION_DIFF_INFORMED_QUERIES is set to false",
  {
    featureEnabled: true,
    diffInformedQueriesEnvVar: false,
  },
  false,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns true when CODEQL_ACTION_DIFF_INFORMED_QUERIES is set to true",
  {
    featureEnabled: false,
    diffInformedQueriesEnvVar: true,
  },
  true,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns false for CodeQL version 2.20.0",
  {
    codeQLVersion: "2.20.0",
  },
  false,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns false for invalid GHES version",
  {
    gitHubVersion: {
      type: GitHubVariant.GHES,
      version: "invalid-version",
    },
  },
  false,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns false for GHES version 3.18.5",
  {
    gitHubVersion: {
      type: GitHubVariant.GHES,
      version: "3.18.5",
    },
  },
  false,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns true for GHES version 3.19.0",
  {
    gitHubVersion: {
      type: GitHubVariant.GHES,
      version: "3.19.0",
    },
  },
  true,
);

testShouldPerformDiffInformedAnalysis.serial(
  "returns false when not a pull request",
  {
    pullRequestBranches: undefined,
  },
  false,
);

test.serial(
  "prepareDiffInformedAnalysis: returns false when not a pull request",
  async (t) => {
    await withTmpDir(async (tmpDir) => {
      setupActionsVars(tmpDir, tmpDir);
      const logger = new RecordingLogger();
      const codeql = mockCodeQLVersion("2.21.0");
      const features = createFeatures([Feature.DiffInformedQueries]);

      sinon.stub(actionsUtil, "getPullRequestBranches").returns(undefined);
      sinon
        .stub(apiClient, "getGitHubVersion")
        .resolves({ type: GitHubVariant.DOTCOM });

      const result = await prepareDiffInformedAnalysis(
        codeql,
        features,
        logger,
      );

      t.false(result);
    });
  },
);

test.serial(
  "prepareDiffInformedAnalysis: returns false when applicability check throws",
  async (t) => {
    await withTmpDir(async (tmpDir) => {
      setupActionsVars(tmpDir, tmpDir);
      const logger = new RecordingLogger();
      const codeql = mockCodeQLVersion("2.21.0");
      // A features implementation whose getValue rejects, simulating an
      // unexpected failure when determining whether diff-informed analysis
      // should run.
      const features: FeatureEnablement = {
        getEnabledDefaultCliVersions: async () => {
          throw new Error("not implemented");
        },
        getValue: async () => {
          throw new Error("feature flag lookup failed");
        },
      };

      const result = await prepareDiffInformedAnalysis(
        codeql,
        features,
        logger,
      );

      t.false(result);
    });
  },
);

test.serial(
  "prepareDiffInformedAnalysis: returns true when the diff is fetched successfully",
  async (t) => {
    await withTmpDir(async (tmpDir) => {
      setupActionsVars(tmpDir, tmpDir);
      const logger = new RecordingLogger();
      const codeql = mockCodeQLVersion("2.21.0");
      const features = createFeatures([Feature.DiffInformedQueries]);

      sinon
        .stub(actionsUtil, "getPullRequestBranches")
        .returns({ base: "main", head: "feature" });
      sinon
        .stub(apiClient, "getGitHubVersion")
        .resolves({ type: GitHubVariant.DOTCOM });
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
      sinon.stub(apiClient, "getApiClient").returns({
        rest: {
          repos: {
            compareCommitsWithBasehead: sinon
              .stub()
              .resolves({ data: { files: [] } }),
          },
        },
      } as any);

      const result = await prepareDiffInformedAnalysis(
        codeql,
        features,
        logger,
      );

      t.true(result);
    });
  },
);

test.serial(
  "prepareDiffInformedAnalysis: returns false when the diff API call fails",
  async (t) => {
    await withTmpDir(async (tmpDir) => {
      setupActionsVars(tmpDir, tmpDir);
      const logger = new RecordingLogger();
      const codeql = mockCodeQLVersion("2.21.0");
      const features = createFeatures([Feature.DiffInformedQueries]);

      sinon
        .stub(actionsUtil, "getPullRequestBranches")
        .returns({ base: "main", head: "feature" });
      sinon
        .stub(apiClient, "getGitHubVersion")
        .resolves({ type: GitHubVariant.DOTCOM });
      const notFoundError: any = new Error("Not Found");
      notFoundError.status = 404;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
      sinon.stub(apiClient, "getApiClient").returns({
        rest: {
          repos: {
            compareCommitsWithBasehead: sinon.stub().rejects(notFoundError),
          },
        },
      } as any);

      const result = await prepareDiffInformedAnalysis(
        codeql,
        features,
        logger,
      );

      t.false(result);
    });
  },
);

function runGetDiffRanges(changes: number, patch: string[] | undefined): any {
  return exportedForTesting.getDiffRanges(
    {
      filename: "test.txt",
      changes,
      patch: patch?.join("\n"),
    },
    new RecordingLogger(),
  );
}

test.serial("getDiffRanges: file unchanged", async (t) => {
  const diffRanges = runGetDiffRanges(0, undefined);
  t.deepEqual(diffRanges, []);
});

test.serial("getDiffRanges: file diff too large", async (t) => {
  const diffRanges = runGetDiffRanges(1000000, undefined);
  t.deepEqual(diffRanges, [
    {
      path: "test.txt",
      startLine: 0,
      endLine: 0,
    },
  ]);
});

test.serial(
  "getDiffRanges: diff thunk with single addition range",
  async (t) => {
    const diffRanges = runGetDiffRanges(2, [
      "@@ -30,6 +50,8 @@",
      " a",
      " b",
      " c",
      "+1",
      "+2",
      " d",
      " e",
      " f",
    ]);
    t.deepEqual(diffRanges, [
      {
        path: "test.txt",
        startLine: 53,
        endLine: 54,
      },
    ]);
  },
);

test.serial(
  "getDiffRanges: diff thunk with single deletion range",
  async (t) => {
    const diffRanges = runGetDiffRanges(2, [
      "@@ -30,8 +50,6 @@",
      " a",
      " b",
      " c",
      "-1",
      "-2",
      " d",
      " e",
      " f",
    ]);
    t.deepEqual(diffRanges, []);
  },
);

test.serial("getDiffRanges: diff thunk with single update range", async (t) => {
  const diffRanges = runGetDiffRanges(2, [
    "@@ -30,7 +50,7 @@",
    " a",
    " b",
    " c",
    "-1",
    "+2",
    " d",
    " e",
    " f",
  ]);
  t.deepEqual(diffRanges, [
    {
      path: "test.txt",
      startLine: 53,
      endLine: 53,
    },
  ]);
});

test.serial("getDiffRanges: diff thunk with addition ranges", async (t) => {
  const diffRanges = runGetDiffRanges(2, [
    "@@ -30,7 +50,9 @@",
    " a",
    " b",
    " c",
    "+1",
    " c",
    "+2",
    " d",
    " e",
    " f",
  ]);
  t.deepEqual(diffRanges, [
    {
      path: "test.txt",
      startLine: 53,
      endLine: 53,
    },
    {
      path: "test.txt",
      startLine: 55,
      endLine: 55,
    },
  ]);
});

test.serial("getDiffRanges: diff thunk with mixed ranges", async (t) => {
  const diffRanges = runGetDiffRanges(2, [
    "@@ -30,7 +50,7 @@",
    " a",
    " b",
    " c",
    "-1",
    " d",
    "-2",
    "+3",
    " e",
    " f",
    "+4",
    "+5",
    " g",
    " h",
    " i",
  ]);
  t.deepEqual(diffRanges, [
    {
      path: "test.txt",
      startLine: 54,
      endLine: 54,
    },
    {
      path: "test.txt",
      startLine: 57,
      endLine: 58,
    },
  ]);
});

test.serial("getDiffRanges: multiple diff thunks", async (t) => {
  const diffRanges = runGetDiffRanges(2, [
    "@@ -30,6 +50,8 @@",
    " a",
    " b",
    " c",
    "+1",
    "+2",
    " d",
    " e",
    " f",
    "@@ -130,6 +150,8 @@",
    " a",
    " b",
    " c",
    "+1",
    "+2",
    " d",
    " e",
    " f",
  ]);
  t.deepEqual(diffRanges, [
    {
      path: "test.txt",
      startLine: 53,
      endLine: 54,
    },
    {
      path: "test.txt",
      startLine: 153,
      endLine: 154,
    },
  ]);
});

test.serial("getDiffRanges: no diff context lines", async (t) => {
  const diffRanges = runGetDiffRanges(2, ["@@ -30 +50,2 @@", "+1", "+2"]);
  t.deepEqual(diffRanges, [
    {
      path: "test.txt",
      startLine: 50,
      endLine: 51,
    },
  ]);
});

test.serial("getDiffRanges: malformed thunk header", async (t) => {
  const diffRanges = runGetDiffRanges(2, ["@@ 30 +50,2 @@", "+1", "+2"]);
  t.deepEqual(diffRanges, undefined);
});

test.serial(
  "getDiffRanges: compare API reports more additions than the patch",
  (t) => {
    const result = exportedForTesting.getDiffRanges(
      {
        filename: "test.txt",
        changes: 2,
        additions: 2,
        patch: "@@ -0,0 +1,2 @@\n+first",
      },
      new RecordingLogger(),
    );
    t.deepEqual(result, [{ path: "test.txt", startLine: 0, endLine: 0 }]);
  },
);

test.serial("getDiffRanges: verified edits keep their precise ranges", (t) => {
  const result = exportedForTesting.getDiffRanges(
    {
      filename: "test.txt",
      changes: 4,
      additions: 3,
      patch: "@@ -1 +1,2 @@\n-old\n+new\n+another\n@@ -8,0 +10 @@\n+last",
    },
    new RecordingLogger(),
  );
  t.deepEqual(result, [
    { path: "test.txt", startLine: 1, endLine: 2 },
    { path: "test.txt", startLine: 10, endLine: 10 },
  ]);
});

test.serial(
  "getDiffRanges: additions outside a hunk trigger whole-file coverage",
  (t) => {
    const result = exportedForTesting.getDiffRanges(
      {
        filename: "test.txt",
        changes: 2,
        additions: 2,
        patch: "@@ -0,0 +1 @@\n+first\n+outside",
      },
      new RecordingLogger(),
    );
    t.deepEqual(result, [{ path: "test.txt", startLine: 0, endLine: 0 }]);
  },
);

test.serial("getDiffRanges: warn when hunk coordinates disagree", (t) => {
  const logger = new RecordingLogger();
  const ranges = exportedForTesting.getDiffRanges(
    {
      filename: "test.txt",
      changes: 2,
      additions: 2,
      patch: "@@ -0,0 +1 @@\n+first\n+outside\n@@ -5,0 +7 @@\n+last",
    },
    logger,
  );
  t.deepEqual(ranges, [{ path: "test.txt", startLine: 0, endLine: 0 }]);
  t.true(
    logger.hasMessage(
      "Inconsistent patch coordinates, using whole-file coverage.",
    ),
  );
});
