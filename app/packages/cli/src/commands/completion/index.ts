import { Command } from "commander";

/** Read only the actual Commander tree; completion never connects or executes. */
export function completionCandidates(program: Command, words: string[]): string[] {
  const prefix = words.at(-1) ?? "";
  let current = program;
  let expectsValue = false;
  let positional = false;
  for (const word of words.slice(0, -1)) {
    if (expectsValue) {
      expectsValue = false;
      continue;
    }
    const option = [...current.options, ...program.options].find(
      (item) => item.long === word || item.short === word,
    );
    if (option) {
      expectsValue = option.required || option.optional;
      continue;
    }
    if (word.startsWith("-")) continue;
    const next = current.commands.find(
      (item) => item.name() === word || item.aliases().includes(word),
    );
    if (next) {
      current = next;
      positional = false;
    } else positional = true;
  }
  if (expectsValue) return [];
  const helper = current.createHelp();
  const commands = positional
    ? []
    : helper.visibleCommands(current).flatMap((item) => [item.name()].concat(item.aliases()));
  const flags = [...helper.visibleOptions(current), ...helper.visibleOptions(program)].flatMap(
    (item) => [item.short, item.long].filter((flag): flag is string => Boolean(flag)),
  );
  return [...new Set([...commands, ...flags, "--help"])]
    .filter((word) => word.startsWith(prefix))
    .sort();
}

export function completionScript(shell: string): string {
  switch (shell) {
    case "bash":
      return `_lyre_complete() {\n  local IFS=$'\\n'\n  COMPREPLY=( $("\${COMP_WORDS[0]}" completion candidates -- "\${COMP_WORDS[@]:1:COMP_CWORD}") )\n}\ncomplete -F _lyre_complete lyre lyre-foundation amble-foundation paseo\n`;
    case "zsh":
      return `#compdef lyre lyre-foundation amble-foundation paseo\n_lyre_complete() {\n  local -a candidates\n  candidates=("\${(@f)$("\${words[1]}" completion candidates -- "\${words[@]:1:$((CURRENT - 1))}")}")\n  compadd -- "\${candidates[@]}"\n}\ncompdef _lyre_complete lyre lyre-foundation amble-foundation paseo\n`;
    case "fish":
      return (
        ["lyre", "lyre-foundation", "amble-foundation", "paseo"]
          .map(
            (name) =>
              `complete -c ${name} -f -a '(command (commandline -opc)[1] completion candidates -- (commandline -opc)[2..-1] (commandline -ct))'`,
          )
          .join("\n") + "\n"
      );
    case "powershell":
      return `Register-ArgumentCompleter -Native -CommandName lyre,lyre-foundation,amble-foundation,paseo -ScriptBlock {\n  param($wordToComplete, $commandAst, $cursorPosition)\n  $prior = @($commandAst.CommandElements | Select-Object -Skip 1 | Where-Object { $_.Extent.EndOffset -lt $cursorPosition } | ForEach-Object { if ($_ -is [System.Management.Automation.Language.StringConstantExpressionAst]) { $_.Value } else { $_.Extent.Text } })\n  $executable = $commandAst.CommandElements[0].Value\n  & $executable completion candidates "--current=$wordToComplete" -- @prior | ForEach-Object {\n    [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_)\n  }\n}\n`;
    default:
      throw { code: "INVALID_SHELL", message: "Choose bash, zsh, fish, or powershell." };
  }
}

export function createCompletionCommand(program: Command): Command {
  const command = new Command("completion")
    .description("Generate shell completion for bash, zsh, fish, or PowerShell")
    .argument("[shell]", "Shell name")
    .action((shell: string | undefined) => {
      if (!shell) command.outputHelp();
      else process.stdout.write(completionScript(shell));
    });
  command
    .command("candidates [words...]", { hidden: true })
    .description("Query registered commands and flags without executing them")
    .allowUnknownOption()
    .option("--current <prefix>", "Current word, including an empty PowerShell word")
    .action((words: string[], options: { current?: string }) => {
      const candidates = completionCandidates(
        program,
        options.current === undefined ? words : [...words, options.current],
      );
      if (candidates.length) process.stdout.write(candidates.join("\n") + "\n");
    });
  return command;
}
