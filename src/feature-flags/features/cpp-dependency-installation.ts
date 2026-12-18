import { defineFeature } from "./definition";

export const cppDependencyInstallation = defineFeature(
  "CppDependencyInstallation",
  "cpp_dependency_installation_enabled",
  {
    defaultValue: false,
    envVar: "CODEQL_EXTRACTOR_CPP_AUTOINSTALL_DEPENDENCIES",
    legacyApi: true,
    minimumVersion: undefined,
  },
);
