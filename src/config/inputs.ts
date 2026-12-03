import * as semver from "semver";

import { ActionState } from "../action-common";
import { getActionVersion } from "../actions-util";
import * as defaults from "../defaults.json";
import { Feature } from "../feature-flags";
import {
  RepositoryProperties,
  RepositoryPropertyName,
} from "../feature-flags/properties";
import { Logger } from "../logging";
import { ConfigurationError } from "../util";

/** Enumerates input names. */
export enum InputName {
  Tools = "tools",
}

/** Enumerates input sources. */
export enum InputSource {
  Workflow = "workflow",
  RepositoryProperty = "repository-property",
}

/**
 * Represents an effective input to the CodeQL Action. That is,
 * the input value that was computed or selected from multiple sources.
 */
export type ComputedInput = {
  /** The value of the property. */
  value: string;
  /** The source of the property. */
  source: InputSource;
};

/**
 * Gets the computed `tools` input. This comes from either the workflow or
 * the repository property. If the value is `latest`, this logs a deprecation
 * warning or throws, as described for `checkToolsLatestInput`.
 *
 * @param action The Action state.
 * @param repositoryProperties The values of known repository properties.
 * @param actionVersion The version of the CodeQL Action that is running.
 * @returns The computed input or `undefined` if there is no input.
 */
export async function getToolsInput(
  action: ActionState<["Logger", "Actions", "FeatureFlags"]>,
  repositoryProperties: Partial<RepositoryProperties>,
  actionVersion: string = getActionVersion(),
): Promise<ComputedInput | undefined> {
  const toolsInput = await selectToolsInput(action, repositoryProperties);
  if (toolsInput?.value === "latest") {
    checkToolsLatestInput(action.logger, toolsInput.source, actionVersion);
  }
  return toolsInput;
}

/**
 * Checks a `tools: latest` input, which CodeQL Action v5 and later don't
 * support. Logs a deprecation warning for earlier versions.
 *
 * @param logger The logger to use for the deprecation warning.
 * @param source Where the `tools: latest` input was configured.
 * @param actionVersion The version of the CodeQL Action that is running.
 * @throws {ConfigurationError} If `actionVersion` is v5 or later.
 */
function checkToolsLatestInput(
  logger: Logger,
  source: InputSource,
  actionVersion: string,
): void {
  const advice = getToolsLatestAdvice(source);
  if (semver.major(actionVersion) >= 5) {
    throw new ConfigurationError(
      "`tools: latest` is not supported by CodeQL Action v5 and later. " +
        "Like `tools: linked`, it selected the version of CodeQL shipped with the Action. " +
        `To use the recommended version of CodeQL, ${advice.remove}. ` +
        `To keep using the version of CodeQL shipped with the Action, ${advice.useLinked}.`,
    );
  }
  logger.warning(
    "`tools: latest` is deprecated and will be removed in CodeQL Action v5. " +
      `Like \`tools: linked\`, it selects CodeQL version ${defaults.cliVersion}, the version shipped with this release of the Action, ` +
      "rather than tracking the newest CodeQL release. " +
      `To use the recommended version of CodeQL, ${advice.remove}. ` +
      `To keep using the version shipped with the Action and remove this warning, ${advice.useLinked}.`,
  );
}

/**
 * Returns advice on replacing `tools: latest` where it was configured.
 *
 * @param source Where the `tools: latest` input was configured.
 * @returns How to remove the input, and how to change it to `linked`.
 */
function getToolsLatestAdvice(source: InputSource): {
  remove: string;
  useLinked: string;
} {
  const property = `\`${RepositoryPropertyName.TOOLS}\` repository property`;
  // A repository property value may start with '!' to take precedence over the
  // workflow input, so ask users to replace `latest` rather than the whole value.
  const advice: Record<InputSource, { remove: string; useLinked: string }> = {
    [InputSource.Workflow]: {
      remove: "remove the `tools` input",
      useLinked: "change the `tools` input to `linked`",
    },
    [InputSource.RepositoryProperty]: {
      remove: `remove the ${property}`,
      useLinked: `replace \`latest\` with \`linked\` in the ${property}`,
    },
  };
  return advice[source];
}

/**
 * Selects the `tools` input from either the workflow or the repository
 * property.
 *
 * @param action The Action state.
 * @param repositoryProperties The values of known repository properties.
 * @returns The selected input or `undefined` if there is no input.
 */
async function selectToolsInput(
  action: ActionState<["Logger", "Actions", "FeatureFlags"]>,
  repositoryProperties: Partial<RepositoryProperties>,
): Promise<ComputedInput | undefined> {
  const name = InputName.Tools;
  const input = action.actions.getOptionalInput(name);
  const propertyValue = repositoryProperties[RepositoryPropertyName.TOOLS];
  const allowRepositoryProperty = await action.features.getValue(
    Feature.ToolsRepositoryProperty,
  );

  // The repository property takes precedence if it starts with an '!'.
  if (allowRepositoryProperty && propertyValue?.startsWith("!")) {
    action.logger.info(
      `Using ${name} input from repository property (enforced): ${propertyValue}`,
    );
    return {
      // Drop the '!' from the value.
      value: propertyValue.substring(1),
      source: InputSource.RepositoryProperty,
    };
  }

  // Otherwise, the input from the workflow takes precedence.
  if (input !== undefined) {
    action.logger.info(`Using ${name} input from workflow: ${input}`);
    return { value: input, source: InputSource.Workflow };
  }

  // Use the repository property if there's no workflow input.
  if (allowRepositoryProperty && propertyValue !== undefined) {
    action.logger.info(
      `Using ${name} input from repository property: ${propertyValue}`,
    );
    return {
      value: propertyValue,
      source: InputSource.RepositoryProperty,
    };
  }

  // There's no input.
  return undefined;
}
