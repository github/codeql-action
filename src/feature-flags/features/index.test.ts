import test from "ava";

import { featureDefinitions } from ".";

test("Feature definitions have unique keys, API names, and environment variables", (t) => {
  const keys = new Set<string>();
  const apiNames = new Set<string>();
  const envVars = new Set<string>();

  for (const { key, apiName, config } of featureDefinitions) {
    t.false(keys.has(key), `Duplicate feature key: ${key}`);
    t.false(apiNames.has(apiName), `Duplicate feature API name: ${apiName}`);
    t.false(
      envVars.has(config.envVar),
      `Duplicate feature env var: ${config.envVar}`,
    );
    keys.add(key);
    apiNames.add(apiName);
    envVars.add(config.envVar);
  }
});
