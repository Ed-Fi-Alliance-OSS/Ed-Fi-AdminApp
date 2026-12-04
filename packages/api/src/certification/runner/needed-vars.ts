import {
  CERT_SCENARIO_STATUS,
  CertScenarioStatus,
  ReadinessScenario,
  ReadinessStep,
  isOtherChoiceOfStepGroup,
  takenScenarioPathChoices,
} from '@edanalytics/models';
import { CapturedVars } from './captured-vars';

const hasVar = (vars: CapturedVars, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(vars, name);

type Source = { producer: ReadinessScenario; vars: string[] };

export const pickNeededVars = (
  scenario: ReadinessScenario,
  step: Pick<ReadinessStep, 'pathGroup' | 'pathChoice'> | null,
  catalogScenarios: ReadinessScenario[],
  capturedVarsByScenarioId: Partial<Record<number, CapturedVars | null>>,
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>> = {},
): CapturedVars => {
  const isCompleted = (producer: ReadinessScenario) =>
    statusByScenarioId[producer.scenarioId] === CERT_SCENARIO_STATUS.completed;
  const taken = takenScenarioPathChoices(catalogScenarios, statusByScenarioId);
  const isUntaken = ({ pathGroup, pathChoice }: ReadinessScenario) => {
    const takenChoices = pathGroup == null ? undefined : taken.get(pathGroup);
    return takenChoices !== undefined && !takenChoices.has(pathChoice);
  };
  const unitOrder = ({ pathGroup, displayOrder }: ReadinessScenario) =>
    pathGroup == null
      ? displayOrder
      : Math.min(
          ...catalogScenarios
            .filter((candidate) => candidate.pathGroup === pathGroup)
            .map((candidate) => candidate.displayOrder),
        );
  // A later scenario re-captures what an earlier one published, so its values are the latest.
  const byPrecedence = ({ producer: a }: Source, { producer: b }: Source) =>
    Number(isUntaken(a)) - Number(isUntaken(b)) ||
    unitOrder(b) - unitOrder(a) ||
    Number(isCompleted(b)) - Number(isCompleted(a)) ||
    a.displayOrder - b.displayOrder;

  const sources = scenario.needs
    .flatMap((need): Source[] => {
      const producer = catalogScenarios.find((candidate) => candidate.name === need.scenario);
      return producer && !isOtherChoiceOfStepGroup(producer, step)
        ? [{ producer, vars: need.vars }]
        : [];
    })
    .sort(byPrecedence);

  const picked: CapturedVars = {};
  for (const { producer, vars } of sources) {
    const captured = capturedVarsByScenarioId[producer.scenarioId];
    if (!captured) continue;
    for (const name of vars) {
      if (hasVar(captured, name) && !hasVar(picked, name)) picked[name] = captured[name];
    }
  }
  return picked;
};

export const withoutUnchangedInjected = (
  captured: CapturedVars,
  injected: CapturedVars,
  ownProvides: readonly string[],
): CapturedVars =>
  Object.fromEntries(
    Object.entries(captured).filter(
      ([name, value]) =>
        !hasVar(injected, name) || ownProvides.includes(name) || injected[name] !== value,
    ),
  );
