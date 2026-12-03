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

type GroupedScenario = Pick<ReadinessScenario, 'scenarioId' | 'pathGroup'>;

const groupBy = <T, K>(items: T[], keyOf: (item: T) => K): Map<K, T[]> => {
  const groups = new Map<K, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
};

const stepIdsWithStatus = (runs: ReadinessStepRun[], status: string): Set<number> =>
  new Set(runs.filter((run) => run.status === status).map((run) => run.stepId));

const pathChoicesByGroup = (steps: ReadinessStep[]): Map<string, ReadinessStep[][]> => {
  const pathSteps = steps.filter((step) => step.pathGroup !== null);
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

/** Steps are the enabled ones. Optional steps never count; a path group needs one fully-passed choice. */
export const deriveScenarioStatus = (
  steps: ReadinessStep[],
  runs: ReadinessStepRun[],
): CertScenarioStatus => {
  const passed = stepIdsWithStatus(runs, CERT_STEP_STATUS.success);
  const failed = stepIdsWithStatus(runs, CERT_STEP_STATUS.failed);
  const coreSteps = steps.filter((step) => !step.isOptional && step.pathGroup === null);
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

/** Steps of the other choices of a path group once one choice fully passed. */
export const notRequiredStepIds = (
  steps: ReadinessStep[],
  runs: ReadinessStepRun[],
): Set<number> => {
  const passed = stepIdsWithStatus(runs, CERT_STEP_STATUS.success);
  const ids = new Set<number>();
  for (const choices of pathChoicesByGroup(steps).values()) {
    if (!choices.some((choice) => allIn(choice, passed))) continue;
    for (const choice of choices)
      if (!allIn(choice, passed)) choice.forEach((step) => ids.add(step.stepId));
  }
  return ids;
};

const readinessUnits = (scenarios: GroupedScenario[]): GroupedScenario[][] => [
  ...scenarios.filter((scenario) => scenario.pathGroup === null).map((scenario) => [scenario]),
  ...groupBy(
    scenarios.filter((scenario) => scenario.pathGroup !== null),
    (scenario) => scenario.pathGroup,
  ).values(),
];

const isCompleted = (
  scenario: GroupedScenario,
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>>,
) => statusByScenarioId[scenario.scenarioId] === CERT_SCENARIO_STATUS.completed;

/** One unit per scenario without a path group, plus one per path group (ready when any member completed). */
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

/** The other members of a path group once one member completed. */
export const notRequiredScenarioIds = (
  scenarios: GroupedScenario[],
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>>,
): Set<number> =>
  new Set(
    readinessUnits(scenarios)
      .filter(
        (unit) =>
          unit[0].pathGroup !== null &&
          unit.some((scenario) => isCompleted(scenario, statusByScenarioId)),
      )
      .flatMap((unit) => unit.filter((scenario) => !isCompleted(scenario, statusByScenarioId)))
      .map((scenario) => scenario.scenarioId),
  );

/** A need on a path group is met by any choice, except from a step on that group: only its own choice. */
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
    const isOtherChoiceOfStepGroup =
      target?.pathGroup != null &&
      target.pathGroup === step?.pathGroup &&
      target.pathChoice !== step.pathChoice;
    return !target || isOtherChoiceOfStepGroup ? [] : [{ target, met: isMet(target, need.vars) }];
  });
  const units = groupBy(resolved, ({ target }) => target.pathGroup ?? target.scenarioId);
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
