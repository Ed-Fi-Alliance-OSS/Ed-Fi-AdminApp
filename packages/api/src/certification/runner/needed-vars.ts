import { ReadinessScenario } from '@edanalytics/models';
import { CapturedVars } from './captured-vars';

const hasVar = (vars: CapturedVars, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(vars, name);

export const pickNeededVars = (
  scenario: ReadinessScenario,
  catalogScenarios: ReadinessScenario[],
  capturedVarsByScenarioId: Partial<Record<number, CapturedVars | null>>,
): CapturedVars => {
  const picked: CapturedVars = {};
  for (const need of scenario.needs) {
    const producer = catalogScenarios.find((candidate) => candidate.name === need.scenario);
    const captured = producer ? capturedVarsByScenarioId[producer.scenarioId] : null;
    if (!captured) continue;
    for (const name of need.vars) {
      if (hasVar(captured, name)) picked[name] = captured[name];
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
