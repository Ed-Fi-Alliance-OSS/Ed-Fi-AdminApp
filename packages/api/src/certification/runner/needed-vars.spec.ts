import { ReadinessScenario } from '@edanalytics/models';
import { pickNeededVars, withoutUnchangedInjected } from './needed-vars';

const scenario = (
  scenarioId: number,
  name: string,
  overrides: Partial<ReadinessScenario> = {},
): ReadinessScenario => ({
  scenarioId,
  name,
  displayOrder: scenarioId,
  pathGroup: null,
  pathChoice: null,
  needs: [],
  ...overrides,
});

const publish = scenario(1, 'Publish');
const pathOne = scenario(2, 'Staff [PATH 1]', { pathGroup: 'staff-delivery', pathChoice: 1 });
const pathTwo = scenario(3, 'Staff [PATH 2]', { pathGroup: 'staff-delivery', pathChoice: 2 });
const consumer = scenario(4, 'Record', {
  needs: [
    { scenario: 'Publish', vars: ['interventionId'] },
    { scenario: 'Staff [PATH 1]', vars: ['staffId'] },
    { scenario: 'Staff [PATH 2]', vars: ['staffId', 'sectionId'] },
  ],
});
const catalog = [publish, pathOne, pathTwo, consumer];

describe('pickNeededVars', () => {
  it('picks only the listed vars of the named scenarios', () => {
    expect(
      pickNeededVars(consumer, catalog, {
        1: { interventionId: 'I1', unlisted: 'secret' },
        2: { staffId: 'S1', other: 'x' },
      }),
    ).toEqual({ interventionId: 'I1', staffId: 'S1' });
  });

  it('leaves out the vars of a scenario that has not captured anything', () => {
    expect(pickNeededVars(consumer, catalog, { 2: { staffId: 'S1' }, 1: null })).toEqual({
      staffId: 'S1',
    });
  });

  it('takes the vars of every path choice that has them', () => {
    expect(pickNeededVars(consumer, catalog, { 3: { staffId: 'S2', sectionId: 'C2' } })).toEqual({
      staffId: 'S2',
      sectionId: 'C2',
    });
  });

  it('returns nothing for a scenario without needs', () => {
    expect(pickNeededVars(publish, catalog, { 1: { interventionId: 'I1' } })).toEqual({});
  });
});

describe('withoutUnchangedInjected', () => {
  const injected = { staffId: 'S1', interventionId: 'I1' };

  it('drops an injected key whose value did not change', () => {
    expect(withoutUnchangedInjected({ staffId: 'S1', own: 'o' }, injected, [])).toEqual({
      own: 'o',
    });
  });

  it('keeps an injected key the scenario changed', () => {
    expect(withoutUnchangedInjected({ staffId: 'S9' }, injected, [])).toEqual({ staffId: 'S9' });
  });

  it('keeps an injected key the scenario provides itself', () => {
    expect(withoutUnchangedInjected({ staffId: 'S1' }, injected, ['staffId'])).toEqual({
      staffId: 'S1',
    });
  });

  it("keeps the scenario's own keys", () => {
    expect(withoutUnchangedInjected({ own: 'o', count: 2 }, injected, [])).toEqual({
      own: 'o',
      count: 2,
    });
  });
});
