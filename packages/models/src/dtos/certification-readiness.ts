import { ScenarioNeed } from './certification-catalog.dto';
import {
  CERT_SCENARIO_STATUS,
  CERT_STEP_STATUS,
  CertScenarioStatus,
} from './certification-step-run.dto';

export type ReadinessStep = {
  stepId: number;
  isOptional: boolean;
  pathGroup: string | null;
  pathChoice: number | null;
};
export type ReadinessStepRun = { stepId: number; status: string };
export type ReadinessScenario = {
  scenarioId: number;
  name: string;
  displayOrder: number;
  pathGroup: string | null;
  pathChoice: number | null;
  needs: ScenarioNeed[];
};
export type ScenarioProgress = { status?: CertScenarioStatus; capturedVarNames: readonly string[] };
/** Alternatives: more than one name only when any choice of a path group would do. */
export type MissingNeed = { scenarioNames: string[] };
export type TakenPathChoices = ReadonlyMap<string, ReadonlySet<number | null>>;

type GroupedScenario = Pick<ReadinessScenario, 'scenarioId'> & { pathGroup?: string | null };

const groupBy = <T, K>(items: T[], keyOf: (item: T) => K): Map<K, T[]> => {
  const groups = new Map<K, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
};

const stepIdsWithStatus = (runs: ReadinessStepRun[], status: string): Set<number> =>
  new Set(runs.filter((run) => run.status === status).map((run) => run.stepId));

const pathChoicesByGroup = (steps: ReadinessStep[]): Map<string, ReadinessStep[][]> => {
  const pathSteps = steps.filter((step) => step.pathGroup != null && !step.isOptional);
  return new Map(
    [...groupBy(pathSteps, (step) => step.pathGroup as string)].map(([group, groupSteps]) => [
      group,
      [...groupBy(groupSteps, (step) => step.pathChoice).values()],
    ]),
  );
};

const allIn = (steps: ReadinessStep[], stepIds: Set<number>): boolean =>
  steps.every((step) => stepIds.has(step.stepId));

const anyIn = (steps: ReadinessStep[], stepIds: Set<number>): boolean =>
  steps.some((step) => stepIds.has(step.stepId));

export const deriveScenarioStatus = (
  steps: ReadinessStep[],
  runs: ReadinessStepRun[],
): CertScenarioStatus => {
  const passed = stepIdsWithStatus(runs, CERT_STEP_STATUS.success);
  const failed = stepIdsWithStatus(runs, CERT_STEP_STATUS.failed);
  const coreSteps = steps.filter((step) => !step.isOptional && step.pathGroup == null);
  const groups = [...pathChoicesByGroup(steps).values()];
  const groupDone = (choices: ReadinessStep[][]) => choices.some((choice) => allIn(choice, passed));

  if (
    anyIn(coreSteps, failed) ||
    groups.some((choices) => !groupDone(choices) && anyIn(choices.flat(), failed))
  )
    return CERT_SCENARIO_STATUS.failed;
  return allIn(coreSteps, passed) && groups.every(groupDone)
    ? CERT_SCENARIO_STATUS.completed
    : CERT_SCENARIO_STATUS.inprogress;
};

export const notRequiredStepIds = (
  steps: ReadinessStep[],
  runs: ReadinessStepRun[],
  takenScenarioChoices: TakenPathChoices = new Map(),
): Set<number> => {
  const passed = stepIdsWithStatus(runs, CERT_STEP_STATUS.success);
  const ids = new Set<number>();
  for (const [group, choices] of pathChoicesByGroup(steps)) {
    const passedHere = choices.some((choice) => allIn(choice, passed));
    const takenElsewhere = takenScenarioChoices.get(group);
    if (!passedHere && !takenElsewhere) continue;
    const isTaken = (choice: ReadinessStep[]) =>
      passedHere ? allIn(choice, passed) : !!takenElsewhere?.has(choice[0].pathChoice);
    for (const choice of choices)
      if (!isTaken(choice)) choice.forEach((step) => ids.add(step.stepId));
  }
  return ids;
};

const readinessUnits = (scenarios: GroupedScenario[]): GroupedScenario[][] => [
  ...scenarios.filter((scenario) => scenario.pathGroup == null).map((scenario) => [scenario]),
  ...groupBy(
    scenarios.filter((scenario) => scenario.pathGroup != null),
    (scenario) => scenario.pathGroup,
  ).values(),
];

const isCompleted = (
  scenario: GroupedScenario,
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>>,
) => statusByScenarioId[scenario.scenarioId] === CERT_SCENARIO_STATUS.completed;

export const takenScenarioPathChoices = (
  scenarios: Pick<ReadinessScenario, 'scenarioId' | 'pathGroup' | 'pathChoice'>[],
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>>,
): TakenPathChoices => {
  const taken = new Map<string, Set<number | null>>();
  for (const scenario of scenarios) {
    if (scenario.pathGroup == null || !isCompleted(scenario, statusByScenarioId)) continue;
    taken.set(
      scenario.pathGroup,
      (taken.get(scenario.pathGroup) ?? new Set()).add(scenario.pathChoice),
    );
  }
  return taken;
};

export const countReadyScenarios = (
  scenarios: GroupedScenario[],
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>>,
): { successful: number; total: number } => {
  const units = readinessUnits(scenarios);
  return {
    successful: units.filter((unit) =>
      unit.some((scenario) => isCompleted(scenario, statusByScenarioId)),
    ).length,
    total: units.length,
  };
};

export const notRequiredScenarioIds = (
  scenarios: GroupedScenario[],
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>>,
): Set<number> =>
  new Set(
    readinessUnits(scenarios)
      .filter(
        (unit) =>
          unit[0].pathGroup != null &&
          unit.some((scenario) => isCompleted(scenario, statusByScenarioId)),
      )
      .flatMap((unit) => unit.filter((scenario) => !isCompleted(scenario, statusByScenarioId)))
      .map((scenario) => scenario.scenarioId),
  );

export const isOtherChoiceOfStepGroup = (
  target: Pick<ReadinessScenario, 'pathGroup' | 'pathChoice'>,
  step: Pick<ReadinessStep, 'pathGroup' | 'pathChoice'> | null,
): boolean =>
  target.pathGroup != null &&
  target.pathGroup === step?.pathGroup &&
  target.pathChoice !== step.pathChoice;

export const findMissingNeeds = (
  scenario: ReadinessScenario,
  step: Pick<ReadinessStep, 'pathGroup' | 'pathChoice'> | null,
  catalogScenarios: ReadinessScenario[],
  progressByScenarioId: Partial<Record<number, ScenarioProgress>>,
): MissingNeed[] => {
  const isMet = (target: ReadinessScenario, vars: string[]) => {
    const progress = progressByScenarioId[target.scenarioId];
    return (
      progress?.status === CERT_SCENARIO_STATUS.completed ||
      vars.every((name) => progress?.capturedVarNames.includes(name))
    );
  };
  const resolved = scenario.needs.flatMap((need) => {
    const target = catalogScenarios.find((candidate) => candidate.name === need.scenario);
    return !target || isOtherChoiceOfStepGroup(target, step)
      ? []
      : [{ target, met: isMet(target, need.vars) }];
  });
  const byTarget = [...groupBy(resolved, ({ target }) => target.scenarioId).values()].map(
    (needs) => ({ target: needs[0].target, met: needs.every(({ met }) => met) }),
  );
  const units = groupBy(byTarget, ({ target }) => target.pathGroup ?? target.scenarioId);
  return [...units.values()]
    .filter((alternatives) => !alternatives.some(({ met }) => met))
    .map((alternatives) =>
      alternatives.map(({ target }) => target).sort((a, b) => a.displayOrder - b.displayOrder),
    )
    .sort((a, b) => a[0].displayOrder - b[0].displayOrder)
    .map((targets) => ({ scenarioNames: targets.map((target) => target.name) }));
};

export const certStepNeedsMessage = (missing: MissingNeed[]): string =>
  missing.length === 0
    ? ''
    : `Run ${missing
        .map((need) => need.scenarioNames.map((name) => `'${name}'`).join(' or '))
        .join(' and ')} first.`;
