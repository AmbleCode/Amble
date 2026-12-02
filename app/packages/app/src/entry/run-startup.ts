// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export interface StartupStep {
  name: string;
  run: () => void;
}

export interface StartupFailure {
  name: string;
  error: unknown;
}

export function runStartup(
  steps: readonly StartupStep[],
  onFailure: (failure: StartupFailure) => void,
): void {
  for (const step of steps) {
    try {
      step.run();
    } catch (error) {
      onFailure({ name: step.name, error });
      return;
    }
  }
}
