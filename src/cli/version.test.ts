import test from "ava";

import { setupTests } from "../testing-utils";

import { isCodeQLVersionAtLeast, type ReleaseVersion } from "./version";

setupTests(test);

const cases: Array<{
  version: string;
  requiredVersion: ReleaseVersion;
  expected: boolean;
}> = [
  { version: "2.27.7", requiredVersion: "2.27.7", expected: true },
  { version: "2.27.6", requiredVersion: "2.27.7", expected: false },
  // Nightly builds may not contain all the changes in the release with the same version.
  {
    version: "2.27.7+202612092225",
    requiredVersion: "2.27.7",
    expected: false,
  },
  { version: "2.27.7+202612092225", requiredVersion: "2.27.6", expected: true },
  { version: "2.27.8+202612162225", requiredVersion: "2.27.7", expected: true },
  { version: "2.28.0+202701062225", requiredVersion: "2.27.9", expected: true },
];

for (const { version, requiredVersion, expected } of cases) {
  test(`isCodeQLVersionAtLeast returns ${expected} for version ${version} and required version ${requiredVersion}`, (t) => {
    t.is(isCodeQLVersionAtLeast(version, requiredVersion), expected);
  });
}

test("isCodeQLVersionAtLeast throws for a version that isn't a semantic version", (t) => {
  t.throws(() => isCodeQLVersionAtLeast("2.27", "2.27.7"), {
    message: "Unable to parse CodeQL CLI version '2.27'.",
  });
});
