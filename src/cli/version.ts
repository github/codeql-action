import * as semver from "semver";

/**
 * Returns whether the CodeQL CLI version `version` is at least the release version
 * `requiredVersion`.
 *
 * @throws if `version` isn't a valid semantic version, or `requiredVersion` isn't a release version
 * such as `2.27.7`.
 */
export function isCodeQLVersionAtLeast(
  version: string,
  requiredVersion: string,
): boolean {
  const parsedRequiredVersion = semver.parse(requiredVersion);
  if (
    parsedRequiredVersion === null ||
    parsedRequiredVersion.prerelease.length > 0 ||
    parsedRequiredVersion.build.length > 0
  ) {
    throw new Error(
      `Required CodeQL CLI version '${requiredVersion}' isn't a release version such as '2.27.7'.`,
    );
  }
  const parsed = semver.parse(version);
  if (parsed === null) {
    throw new Error(`Unable to parse CodeQL CLI version '${version}'.`);
  }
  // For a given CodeQL version `R.M.P`, nightlies are pre-releases which are not guaranteed to
  // contain all of the features of the final `R.M.P` release. However, we currently tag them
  // incorrectly and use build metadata instead of pre-release identifiers in their version strings.
  // Consequently, `semver.gte` does not consider one of our nightlies to predate the full release.
  // We work around this here so that the ordering works as intended.
  if (parsed.build.length > 0 && parsed.prerelease.length === 0) {
    return semver.gte(
      `${parsed.major}.${parsed.minor}.${parsed.patch}-0`,
      parsedRequiredVersion,
    );
  }
  return semver.gte(parsed, parsedRequiredVersion);
}
