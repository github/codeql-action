/*
 * Use this script to verify which database files are preserved by the cache
 * path patterns. It archives the selected paths with @actions/cache and
 * extracts them into a separate workspace.
 *
 * Example:
 * npx tsx ./pr-checks/archive-then-extract.ts "$RUNNER_TEMP/codeql_databases" \
 *   "$RUNNER_TEMP/overlay-cache-restore" go javascript python
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";

import * as cacheUtils from "@actions/cache/lib/internal/cacheUtils";
import * as tar from "@actions/cache/lib/internal/tar";

import { getCachePaths } from "../src/overlay/caching";

const [dbLocationArg, restoreRootArg, ...languages] = process.argv.slice(2);
if (!dbLocationArg || !restoreRootArg || languages.length === 0) {
  throw new Error(
    "Usage: archive-then-extract.ts <db-location> <restore-root> <language...>",
  );
}

const dbLocation = path.resolve(dbLocationArg);
const restoreRoot = path.resolve(restoreRootArg);
const compressionMethod = await cacheUtils.getCompressionMethod();

// Resolve @actions/cache glob patterns to paths.
process.env.GITHUB_WORKSPACE = path.dirname(dbLocation);
const resolvedPaths = await cacheUtils.resolvePaths(
  getCachePaths({ dbLocation, languages }),
);

// Use @actions/cache to create the archive.
const archiveDir = path.join(restoreRoot, "archive");
await fs.mkdir(archiveDir, { recursive: true });
await tar.createTar(archiveDir, resolvedPaths, compressionMethod);

// Use @actions/cache to extract the archive.
const extractedWorkspace = path.join(restoreRoot, "workspace");
await fs.mkdir(extractedWorkspace, { recursive: true });
process.env.GITHUB_WORKSPACE = extractedWorkspace;
await tar.extractTar(
  path.join(archiveDir, cacheUtils.getCacheFileName(compressionMethod)),
  compressionMethod,
);
