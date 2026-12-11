import * as semver from "semver";

/**
 * Returns whether the CodeQL CLI version `version` is at least `requiredVersion`, which is expected
 * to be a release version such as `2.27.7`.
 *
 * Nightly builds are versioned as the next release plus build metadata, for example
 * `2.27.7+202612092225`, so a nightly build may not contain all the changes in the release with the
 * same version. A version with build metadata and no pre-release tag is therefore treated as older
 * than the release with the same version, but newer than any earlier release.
 *
 * @throws if `version` isn't a valid semantic version.
 */
export function isCodeQLVersionAtLeast(
  version: string,
  requiredVersion: string,
): boolean {
  const parsed = semver.parse(version);
  if (parsed === null) {
    throw new Error(`Unable to parse CodeQL CLI version '${version}'.`);
  }
  if (parsed.build.length > 0 && parsed.prerelease.length === 0) {
    // Compare the nightly build as a pre-release of its version.
    return semver.gte(
      `${parsed.major}.${parsed.minor}.${parsed.patch}-0`,
      requiredVersion,
    );
  }
  return semver.gte(parsed, requiredVersion);
}
