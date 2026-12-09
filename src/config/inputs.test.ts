import test from "ava";
import sinon from "sinon";

import { ActionsEnv } from "../actions-util";
import { Feature } from "../feature-flags";
import { RepositoryPropertyName } from "../feature-flags/properties";
import { callee } from "../testing-utils";
import { ConfigurationError } from "../util";

import { ComputedInput, getToolsInput, InputName, InputSource } from "./inputs";

test("getToolsInput - undefined if there's no input", async (t) => {
  await callee(getToolsInput).withArgs({}).passes(t.is, undefined);
});

const expectedWorkflowResult: ComputedInput = {
  source: InputSource.Workflow,
  value: "workflow-input-value",
};

const expectedRepositoryPropertyResult: ComputedInput = {
  source: InputSource.RepositoryProperty,
  value: "repo-property-input-value",
};

function stubGetToolsInput(actions: ActionsEnv) {
  sinon
    .stub(actions, "getOptionalInput")
    .withArgs(InputName.Tools)
    .returns(expectedWorkflowResult.value);
}

const workflowLogMessage = `Using ${InputName.Tools} input from workflow:`;

test("getToolsInput - returns workflow input if available", async (t) => {
  await callee(getToolsInput)
    .withActions(stubGetToolsInput)
    .withArgs({})
    .logs(t, workflowLogMessage)
    .passes(t.deepEqual, expectedWorkflowResult);
});

test("getToolsInput - returns repository property value if enforced", async (t) => {
  const target = callee(getToolsInput)
    .withActions(stubGetToolsInput)
    .withArgs({
      [RepositoryPropertyName.TOOLS]: `!${expectedRepositoryPropertyResult.value}`,
    });

  // We expect the repository value if provided and the FF is enabled.
  const enforcedLogMessage = `Using ${InputName.Tools} input from repository property (enforced):`;
  await target
    .withFeatures([Feature.ToolsRepositoryProperty])
    .logs(t, enforcedLogMessage)
    .passes(t.deepEqual, expectedRepositoryPropertyResult);
  await target
    .notLogs(t, enforcedLogMessage)
    .logs(t, workflowLogMessage)
    .passes(t.deepEqual, expectedWorkflowResult);
});

test("getToolsInput - prefers workflow input", async (t) => {
  const target = callee(getToolsInput)
    .withActions(stubGetToolsInput)
    .withArgs({
      [RepositoryPropertyName.TOOLS]: expectedRepositoryPropertyResult.value,
    });

  // We expect the workflow input regardless of the FF state.
  await target
    .withFeatures([Feature.ToolsRepositoryProperty])
    .logs(t, workflowLogMessage)
    .passes(t.deepEqual, expectedWorkflowResult);
  await target
    .logs(t, workflowLogMessage)
    .passes(t.deepEqual, expectedWorkflowResult);
});

test("getToolsInput - returns repository property", async (t) => {
  const target = callee(getToolsInput).withArgs({
    [RepositoryPropertyName.TOOLS]: expectedRepositoryPropertyResult.value,
  });

  // We expect the repository property if the FF is enabled or undefined otherwise.
  await target
    .withFeatures([Feature.ToolsRepositoryProperty])
    .logs(t, `Using ${InputName.Tools} input from repository property:`)
    .passes(t.deepEqual, expectedRepositoryPropertyResult);
  await target.passes(t.is, undefined);
});

function stubWorkflowToolsInput(value: string) {
  return (actions: ActionsEnv) => {
    sinon
      .stub(actions, "getOptionalInput")
      .withArgs(InputName.Tools)
      .returns(value);
  };
}

const latestDeprecationMessage =
  "The `latest` value for the `tools` input is deprecated";
const workflowRemoveAdvice = "remove the `tools` input.";
const workflowUseLinkedAdvice =
  "use `tools: linked`, which has the same behavior as `latest`.";

test("getToolsInput - warns about `latest` from the workflow input before v5", async (t) => {
  await callee(getToolsInput)
    .withActions(stubWorkflowToolsInput("latest"))
    .withArgs({}, "4.39.6")
    .logs(
      t,
      latestDeprecationMessage,
      workflowRemoveAdvice,
      workflowUseLinkedAdvice,
    )
    .passes(t.deepEqual, { source: InputSource.Workflow, value: "latest" });
});

test("getToolsInput - warns about `latest` from an enforced repository property before v5", async (t) => {
  // The workflow input is ignored because the repository property starts with '!'.
  await callee(getToolsInput)
    .withActions(stubWorkflowToolsInput("linked"))
    .withFeatures([Feature.ToolsRepositoryProperty])
    .withArgs({ [RepositoryPropertyName.TOOLS]: "!latest" }, "4.39.6")
    .logs(
      t,
      latestDeprecationMessage,
      "remove the `github-codeql-tools` repository property.",
      "replace `latest` with `linked`, which has the same behavior, in the `github-codeql-tools` repository property.",
    )
    .notLogs(t, workflowRemoveAdvice, workflowUseLinkedAdvice)
    .passes(t.deepEqual, {
      source: InputSource.RepositoryProperty,
      value: "latest",
    });
});

test("getToolsInput - throws a configuration error for `latest` from v5", async (t) => {
  await callee(getToolsInput)
    .withActions(stubWorkflowToolsInput("latest"))
    .withArgs({}, "5.0.0")
    .notLogs(t, latestDeprecationMessage)
    .throws(t, {
      instanceOf: ConfigurationError,
      message:
        "The `latest` value for the `tools` input is not supported by CodeQL Action v5 and later. " +
        "This value selected the version of CodeQL shipped with the release of the Action in use, rather than tracking the newest CodeQL release. " +
        "To use the recommended version of CodeQL, remove the `tools` input. " +
        "Or, to continue selecting the version of CodeQL shipped with the release of the Action in use, use `tools: linked`, which has the same behavior as `latest`.",
    });
});

test("getToolsInput - does not warn about `linked`", async (t) => {
  await callee(getToolsInput)
    .withActions(stubWorkflowToolsInput("linked"))
    .withArgs({})
    .notLogs(t, latestDeprecationMessage)
    .passes(t.deepEqual, { source: InputSource.Workflow, value: "linked" });
});
