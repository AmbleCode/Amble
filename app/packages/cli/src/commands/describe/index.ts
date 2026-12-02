// Offline discovery of the registered CLI surface. Commander registration is the only source
// read here, so help, option parsing and command execution keep their existing owners.
import { Command, type Argument, type Option } from "commander";
import {
  defaultOutputOptions,
  toCommandError,
  type CommandError,
  type OutputFormat,
  type OutputOptions,
  type OutputSchema,
  type SingleResult,
} from "../../output/index.js";
// This module is itself loaded on demand, so the synchronous renderers cost the hot paths nothing.
import { render, renderError } from "../../output/render.js";
import { addJsonOption } from "../../utils/command-options.js";

/** Public, static output information. Never attach invocation data or credentials. */
export interface CommandOutputMetadata {
  readonly kind: string;
  readonly description: string;
  readonly fields?: readonly string[];
}

export interface DescribedArgument {
  readonly name: string;
  /** Commander argument syntax, including angle/bracket form and any variadic suffix. */
  readonly syntax: string;
  readonly description: string;
  readonly required: boolean;
  readonly variadic: boolean;
  readonly choices: readonly string[];
  /** Registered default, present only when the argument declares one. */
  readonly default?: unknown;
}

export interface DescribedOption {
  readonly flags: string;
  readonly description: string;
  /** True when the option must appear for the command to run. */
  readonly mandatory: boolean;
  readonly value: "required" | "optional" | "none";
  readonly variadic: boolean;
  readonly negated: boolean;
  readonly choices: readonly string[];
  /** Registered default, present only when the option declares one. */
  readonly default?: unknown;
}

export interface DescribedCommandSummary {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly description: string;
}

export interface DescribedCommand extends DescribedCommandSummary {
  /** Canonical command names, so an alias resolves to the path help uses. */
  readonly path: readonly string[];
  readonly arguments: readonly DescribedArgument[];
  readonly options: readonly DescribedOption[];
  /** Options accepted from an ancestor, which the selected command does not redeclare. */
  readonly inheritedOptions: readonly DescribedOption[];
  readonly output: CommandOutputMetadata | null;
  readonly commands: readonly (DescribedCommandSummary | DescribedCommand)[];
}

const outputMetadata = new WeakMap<Command, CommandOutputMetadata>();

export function setCommandOutputMetadata(command: Command, metadata: CommandOutputMetadata): void {
  outputMetadata.set(command, {
    kind: metadata.kind,
    description: metadata.description,
    ...(metadata.fields ? { fields: [...metadata.fields] } : {}),
  });
}

const descriptionSchema: OutputSchema<DescribedCommand> = {
  idField: "name",
  columns: [{ header: "COMMAND", field: "name" }],
  renderHuman: (result) => JSON.stringify(result.data, null, 2),
};

function optionValueKind(option: Option): DescribedOption["value"] {
  if (option.required) return "required";
  if (option.optional) return "optional";
  return "none";
}

/** Copy the live Commander arrays; a caller must never be handed registration state. */
function describeOption(option: Option): DescribedOption {
  return {
    flags: option.flags,
    description: option.description,
    mandatory: option.mandatory,
    value: optionValueKind(option),
    variadic: option.variadic,
    negated: option.negate,
    choices: [...(option.argChoices ?? [])],
    ...(option.defaultValue === undefined ? {} : { default: option.defaultValue }),
  };
}

function describeArgument(argument: Argument): DescribedArgument {
  const name = `${argument.name()}${argument.variadic ? "..." : ""}`;
  return {
    name: argument.name(),
    syntax: argument.required ? `<${name}>` : `[${name}]`,
    description: argument.description,
    required: argument.required,
    variadic: argument.variadic,
    choices: [...(argument.argChoices ?? [])],
    ...(argument.defaultValue === undefined ? {} : { default: argument.defaultValue }),
  };
}

function summarize(command: Command): DescribedCommandSummary {
  return {
    name: command.name(),
    aliases: [...command.aliases()],
    description: command.description(),
  };
}

function inheritedOptions(command: Command): Option[] {
  const inherited: Option[] = [];
  for (let ancestor = command.parent; ancestor; ancestor = ancestor.parent) {
    for (const option of ancestor.options) {
      const key = option.attributeName();
      if (command.options.some((own) => own.attributeName() === key)) continue;
      if (inherited.some((seen) => seen.attributeName() === key)) continue;
      inherited.push(option);
    }
  }
  return inherited;
}

function resolveCommand(
  root: Command,
  path: readonly string[],
): { command: Command; path: string[] } {
  let selected = root;
  const canonical: string[] = [];
  for (const segment of path) {
    const child = selected.commands.find(
      (candidate) => candidate.name() === segment || candidate.aliases().includes(segment),
    );
    if (!child) {
      const failure: CommandError = {
        code: "UNKNOWN_COMMAND_PATH",
        message: `Unknown command path: ${path.join(" ")}`,
      };
      throw failure;
    }
    selected = child;
    canonical.push(child.name());
  }
  return { command: selected, path: canonical };
}

/**
 * Describe one registered command, or with `all` its complete descendant tree. Names and aliases
 * resolve to canonical paths. This reads registration only: it parses nothing, resolves no daemon
 * target and runs no action.
 */
export function describeCommand(
  root: Command,
  path: readonly string[] = [],
  all = false,
): DescribedCommand {
  const resolved = resolveCommand(root, path);

  const visit = (command: Command, commandPath: string[]): DescribedCommand => ({
    path: commandPath,
    ...summarize(command),
    arguments: command.registeredArguments.map(describeArgument),
    options: command.options.map(describeOption),
    inheritedOptions: inheritedOptions(command).map(describeOption),
    output: outputMetadata.get(command) ?? null,
    commands: command.commands.map((child) =>
      all ? visit(child, [...commandPath, child.name()]) : summarize(child),
    ),
  });

  return visit(resolved.command, resolved.path);
}

/**
 * Mirrors output/with-output.ts#extractOutputOptions. describe cannot reuse withOutput because that
 * wrapper resolves a daemon target from the environment, which offline discovery must not do.
 */
function resolveFormat(requested: unknown): OutputFormat {
  const value = typeof requested === "string" ? requested.trim().toLowerCase() : "";
  if (value === "" || value === "table" || value === "cli") return "table";
  if (value === "json" || value === "yaml") return value;
  const failure: CommandError = {
    code: "INVALID_FORMAT",
    message: `Unsupported output format: ${String(requested)}`,
    details: "Supported formats: table, json, yaml",
  };
  throw failure;
}

/**
 * Nearest ancestor wins. Commander's own optsWithGlobals lets a root default overwrite the value
 * parsed after a subcommand, so `-o json describe x` and `describe x -o json` must agree.
 */
function inheritedInvocation(command: Command): Record<string, unknown> {
  const ancestors: Command[] = [];
  for (let ancestor = command.parent; ancestor; ancestor = ancestor.parent)
    ancestors.unshift(ancestor);
  return Object.assign({}, ...ancestors.map((ancestor) => ancestor.opts()));
}

function renderOptions(inherited: Record<string, unknown>, json: boolean): OutputOptions {
  return {
    format: json ? "json" : resolveFormat(inherited.format),
    quiet: inherited.quiet === true,
    noHeaders: inherited.headers === false,
    noColor: inherited.color === false,
  };
}

/** An unsupported --format is itself the failure here, so errors always render in a known format. */
function errorOptions(inherited: Record<string, unknown>, json: boolean): OutputOptions {
  return {
    ...defaultOutputOptions,
    format: json ? "json" : "table",
    noColor: inherited.color === false,
  };
}

function writeOut(command: Command, value: string): void {
  const configured = command.configureOutput().writeOut;
  if (configured) configured(value);
  else process.stdout.write(value);
}

export function createDescribeCommand(root: Command): Command {
  const command = addJsonOption(
    new Command("describe")
      .description("Describe registered CLI commands without connecting to a computer")
      .argument("[path...]", "Command path (names or aliases); omit for the CLI root")
      .option("--all", "Include the complete tree beneath the selected command"),
  ).action((path: string[] | undefined, _options: unknown, owner: Command) => {
    const inherited = inheritedInvocation(owner);
    const local = owner.opts<{ all?: boolean; json?: boolean }>();
    const json = local.json === true || inherited.json === true;

    try {
      const data = describeCommand(root, path ?? [], local.all === true);
      const result: SingleResult<DescribedCommand> = {
        type: "single",
        data,
        schema: descriptionSchema,
      };
      writeOut(owner, `${render(result, renderOptions(inherited, json))}\n`);
    } catch (cause) {
      const failure = toCommandError(cause);
      owner.error(renderError(failure, errorOptions(inherited, json)), {
        code: failure.code,
        exitCode: 1,
      });
    }
  });

  setCommandOutputMetadata(command, {
    kind: "single",
    description: "Registered command description; --all expands descendants recursively",
    fields: [
      "path",
      "name",
      "aliases",
      "description",
      "arguments",
      "options",
      "inheritedOptions",
      "output",
      "commands",
    ],
  });
  return command;
}
