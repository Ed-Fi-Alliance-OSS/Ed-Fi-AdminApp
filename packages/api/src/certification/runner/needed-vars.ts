import {
  CERT_SCENARIO_STATUS,
  CertScenarioStatus,
  ReadinessScenario,
  ReadinessStep,
  isOtherChoiceOfStepGroup,
} from '@edanalytics/models';
import { CapturedVars } from './captured-vars';

const hasVar = (vars: CapturedVars, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(vars, name);

export const pickNeededVars = (
  scenario: ReadinessScenario,
  step: Pick<ReadinessStep, 'pathGroup' | 'pathChoice'> | null,
  catalogScenarios: ReadinessScenario[],
  capturedVarsByScenarioId: Partial<Record<number, CapturedVars | null>>,
  statusByScenarioId: Partial<Record<number, CertScenarioStatus>> = {},
): CapturedVars => {
  const isCompleted = (producer: ReadinessScenario) =>
    statusByScenarioId[producer.scenarioId] === CERT_SCENARIO_STATUS.completed;
  const sources = scenario.needs
    .flatMap((need) => {
      const producer = catalogScenarios.find((candidate) => candidate.name === need.scenario);
      return producer && !isOtherChoiceOfStepGroup(producer, step)
        ? [{ producer, vars: need.vars }]
        : [];
    })
    .sort(
      (a, b) =>
        Number(isCompleted(b.producer)) - Number(isCompleted(a.producer)) ||
        a.producer.displayOrder - b.producer.displayOrder,
    );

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
