import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { CERT_FORMER_USER_NAME } from '@edanalytics/models';
import { User } from '@edanalytics/models-server';
import { In } from 'typeorm';
import { CertificationStepRunsService, toSavedStepRunDto } from './certification-step-runs.service';

type Deps = Partial<{
  runScenarioRepository: unknown;
  stepRunRepository: unknown;
  stepErrorRepository: unknown;
  stepRunLogRepository: unknown;
}>;

// Named dependencies instead of positional arguments; unset ones are empty stubs.
const makeService = (deps: Deps) =>
  new CertificationStepRunsService(
    (deps.runScenarioRepository ?? {}) as never,
    (deps.stepRunRepository ?? {}) as never,
    (deps.stepErrorRepository ?? {}) as never,
    (deps.stepRunLogRepository ?? {}) as never,
  );

describe('CertificationStepRunsService.findStepRuns', () => {
  let runScenarioRepository: { findOne: jest.Mock };
  let stepRunRepository: { find: jest.Mock; findOne: jest.Mock };
  let stepErrorRepository: { find: jest.Mock };
  let service: CertificationStepRunsService;

  const find = (
    overrides: Partial<Parameters<CertificationStepRunsService['findStepRuns']>[0]> = {},
  ) => service.findStepRuns({ certificationRunId: 7, scenarioId: 20, ...overrides });

  beforeEach(() => {
    runScenarioRepository = { findOne: jest.fn().mockResolvedValue({ status: 'failed' }) };
    stepRunRepository = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    stepErrorRepository = { find: jest.fn().mockResolvedValue([]) };
    service = makeService({ runScenarioRepository, stepRunRepository, stepErrorRepository });
  });

  it("reads the given run's rows of the scenario", async () => {
    await find();

    expect(stepRunRepository.find).toHaveBeenCalledWith({
      where: { certificationRunId: 7, scenarioId: 20 },
    });
    expect(runScenarioRepository.findOne).toHaveBeenCalledWith({
      where: { certificationRunId: 7, scenarioId: 20 },
    });
  });

  it('returns saved steps with inputs, ISO ranAt and mapped errors', async () => {
    stepRunRepository.find.mockResolvedValue([
      {
        stepRunId: 55,
        stepId: 101,
        status: 'failed',
        runAt: new Date('2026-10-15T15:00:00.000Z'),
        inputs: { studentUniqueId: 'S1' },
        responseStatus: 404,
      },
      {
        stepRunId: 56,
        stepId: 102,
        status: 'success',
        runAt: new Date('2026-10-15T15:05:00.000Z'),
        inputs: null,
        responseStatus: null,
      },
    ]);
    stepErrorRepository.find.mockResolvedValue([
      {
        stepRunId: 55,
        kind: 'exception',
        field: null,
        expected: null,
        observed: 'The API returned HTTP 404 Not Found.',
        message: 'No Student found',
      },
      {
        stepRunId: 55,
        kind: 'assertion',
        field: 'middleName',
        expected: 'Text, not empty',
        observed: null,
        message: null,
      },
    ]);

    await expect(find()).resolves.toEqual({
      scenarioStatus: 'failed',
      steps: [
        {
          stepId: 101,
          status: 'failed',
          ranAt: '2026-10-15T15:00:00.000Z',
          inputs: { studentUniqueId: 'S1' },
          responseStatus: 404,
          errors: [
            {
              kind: 'exception',
              field: null,
              expected: null,
              observed: 'The API returned HTTP 404 Not Found.',
              message: 'No Student found',
            },
            {
              kind: 'assertion',
              field: 'middleName',
              expected: 'Text, not empty',
              observed: null,
              message: null,
            },
          ],
        },
        {
          stepId: 102,
          status: 'success',
          ranAt: '2026-10-15T15:05:00.000Z',
          inputs: null,
          responseStatus: null,
          errors: [],
        },
      ],
    });
    expect(stepRunRepository.find).toHaveBeenCalledWith({
      where: { certificationRunId: 7, scenarioId: 20 },
    });
    expect(stepErrorRepository.find).toHaveBeenCalledWith({
      where: { stepRunId: In([55, 56]) },
      order: { errorId: 'ASC' },
    });
    expect(runScenarioRepository.findOne).toHaveBeenCalledWith({
      where: { certificationRunId: 7, scenarioId: 20 },
    });
  });

  it('returns a null scenario status and skips the error lookup when no step of the scenario ran', async () => {
    runScenarioRepository.findOne.mockResolvedValue(null);

    await expect(find()).resolves.toEqual({ scenarioStatus: null, steps: [] });
    expect(stepErrorRepository.find).not.toHaveBeenCalled();
  });
});

describe('CertificationStepRunsService.findScenarioStatuses', () => {
  let runScenarioRepository: { find: jest.Mock };
  let stepRunRepository: { find: jest.Mock };
  let stepErrorRepository: { find: jest.Mock };
  let service: CertificationStepRunsService;

  const findStatuses = (status = 'DRAFT') =>
    service.findScenarioStatuses({ certificationRunId: 7, status } as never);

  beforeEach(() => {
    runScenarioRepository = {
      find: jest.fn().mockResolvedValue([
        { scenarioId: 1, status: 'completed', capturedVars: { a: 1, b: 'x' } },
        { scenarioId: 2, status: 'failed', capturedVars: null },
      ]),
    };
    stepRunRepository = { find: jest.fn() };
    stepErrorRepository = { find: jest.fn() };
    service = makeService({ runScenarioRepository, stepRunRepository, stepErrorRepository });
  });

  it('lists no captured names for a row whose captured vars the blocking check would reject', async () => {
    runScenarioRepository.find.mockResolvedValue([
      { scenarioId: 1, status: 'completed', capturedVars: { a: 1, resourceBaseUrl: 'x' } },
      { scenarioId: 2, status: 'completed', capturedVars: { nested: { a: 1 } } },
    ]);
    const { scenarios } = await findStatuses();
    expect(scenarios.map((scenario) => scenario.capturedVarNames)).toEqual([[], []]);
  });

  it('returns the run with canExecuteSteps and its scenario statuses', async () => {
    await expect(findStatuses()).resolves.toEqual({
      run: { runId: 7, status: 'DRAFT', canExecuteSteps: true },
      scenarios: [
        { scenarioId: 1, status: 'completed', capturedVarNames: ['a', 'b'] },
        { scenarioId: 2, status: 'failed', capturedVarNames: [] },
      ],
    });
    expect(JSON.stringify(await findStatuses())).not.toContain('"x"');
    expect(runScenarioRepository.find).toHaveBeenCalledWith({
      where: { certificationRunId: 7 },
    });
  });

  it.each(['READY_FOR_REVIEW', 'IN_REVIEW', 'READY_FOR_REVIEW_WITH_CHANGES', 'APPROVED'])(
    'says steps cannot run while the run is %s',
    async (status) => {
      await expect(findStatuses(status)).resolves.toMatchObject({
        run: { runId: 7, status, canExecuteSteps: false },
      });
    },
  );

  it('says steps can run while the run is Changes requested', async () => {
    await expect(findStatuses('CHANGES_REQUESTED')).resolves.toMatchObject({
      run: { status: 'CHANGES_REQUESTED', canExecuteSteps: true },
    });
  });

  it('omits scenarios without a row', async () => {
    runScenarioRepository.find.mockResolvedValue([{ scenarioId: 2, status: 'inprogress' }]);

    await expect(findStatuses()).resolves.toMatchObject({
      scenarios: [{ scenarioId: 2, status: 'inprogress' }],
    });
  });
});

describe('CertificationStepRunsService.findStepSnapshot', () => {
  let stepRunRepository: { findOne: jest.Mock };
  let service: CertificationStepRunsService;

  const findSnapshot = () => service.findStepSnapshot({ certificationRunId: 7, stepId: 101 });

  beforeEach(() => {
    stepRunRepository = { findOne: jest.fn() };
    service = makeService({ stepRunRepository });
  });

  it("reads only the given run's result of the step, selecting the hidden snapshot column", async () => {
    stepRunRepository.findOne.mockResolvedValue({ responseStatus: 200, responseSnapshot: null });

    await findSnapshot();

    expect(stepRunRepository.findOne).toHaveBeenCalledWith({
      where: { stepId: 101, certificationRunId: 7 },
      select: { stepRunId: true, responseStatus: true, responseSnapshot: true },
    });
  });

  it("reads through the caller's transaction when given one", async () => {
    const txRepository = {
      findOne: jest.fn().mockResolvedValue({ responseStatus: null, responseSnapshot: null }),
    };
    const em = { withRepository: jest.fn(() => txRepository) };

    await service.findStepSnapshot({ certificationRunId: 7, stepId: 101 }, em as never);

    expect(em.withRepository).toHaveBeenCalledWith(stepRunRepository);
    expect(txRepository.findOne).toHaveBeenCalled();
    expect(stepRunRepository.findOne).not.toHaveBeenCalled();
  });

  it('returns a stored body', async () => {
    stepRunRepository.findOne.mockResolvedValue({
      responseStatus: 200,
      responseSnapshot: { state: 'body', body: '[]' },
    });

    await expect(findSnapshot()).resolves.toEqual({ state: 'body', body: '[]' });
  });

  it('returns the size of a body that was too large to keep', async () => {
    stepRunRepository.findOne.mockResolvedValue({
      responseStatus: 200,
      responseSnapshot: { state: 'tooLarge', sizeBytes: 81234 },
    });

    await expect(findSnapshot()).resolves.toEqual({ state: 'tooLarge', sizeBytes: 81234 });
  });

  it('returns none when the request was never sent', async () => {
    stepRunRepository.findOne.mockResolvedValue({ responseStatus: null, responseSnapshot: null });

    await expect(findSnapshot()).resolves.toEqual({ state: 'none' });
  });

  it('returns deleted when a response was received but its snapshot was cleared', async () => {
    stepRunRepository.findOne.mockResolvedValue({ responseStatus: 404, responseSnapshot: null });

    await expect(findSnapshot()).resolves.toEqual({ state: 'deleted' });
  });

  it('throws NotFound when the step never ran in this run', async () => {
    stepRunRepository.findOne.mockResolvedValue(null);

    await expect(findSnapshot()).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('toSavedStepRunDto', () => {
  it('maps a saved step run with only its own errors', () => {
    const stepRun = {
      stepRunId: 55,
      stepId: 101,
      status: 'failed',
      runAt: new Date('2026-10-15T15:00:00.000Z'),
      inputs: { studentUniqueId: 'S1' },
      responseStatus: undefined,
    } as never;
    const errors = [
      {
        stepRunId: 55,
        kind: 'exception',
        field: null,
        expected: null,
        observed: 'x',
        message: 'm',
      },
      { stepRunId: 99, kind: 'assertion', field: 'f', expected: 'a', observed: 'b', message: null },
    ] as never;

    expect(toSavedStepRunDto(stepRun, errors)).toEqual({
      stepId: 101,
      status: 'failed',
      ranAt: '2026-10-15T15:00:00.000Z',
      inputs: { studentUniqueId: 'S1' },
      responseStatus: null,
      errors: [{ kind: 'exception', field: null, expected: null, observed: 'x', message: 'm' }],
    });
  });
});

describe('CertificationStepRunsService.findStepLog', () => {
  let builder: Record<string, jest.Mock>;
  let stepRunLogRepository: { createQueryBuilder: jest.Mock };
  let service: CertificationStepRunsService;

  const row = (overrides: Record<string, unknown> = {}) => ({
    stepRunLogId: 3,
    stepId: 101,
    status: 'failed',
    responseStatus: 400,
    ranAt: new Date('2026-12-21T15:00:00.000Z'),
    userId: 9,
    step: { stepName: 'createStudent', displayName: 'Create student' },
    user: { displayName: 'Ann Vendor' },
    ...overrides,
  });

  const readLog = (page: { offset: number; limit: number } = { offset: 50, limit: 50 }) =>
    service.findStepLog({ certificationRunId: 7, scenarioId: 20 }, page);

  beforeEach(() => {
    builder = {};
    for (const method of [
      'leftJoinAndSelect',
      'leftJoinAndMapOne',
      'where',
      'andWhere',
      'orderBy',
      'addOrderBy',
      'offset',
      'limit',
    ]) {
      builder[method] = jest.fn().mockReturnThis();
    }
    builder.getManyAndCount = jest.fn().mockResolvedValue([[row()], 120]);
    stepRunLogRepository = { createQueryBuilder: jest.fn().mockReturnValue(builder) };
    service = makeService({ stepRunLogRepository });
  });

  it('reads the given run and scenario only', async () => {
    await readLog();

    expect(stepRunLogRepository.createQueryBuilder).toHaveBeenCalledWith('log');
    expect(builder.where).toHaveBeenCalledWith('log.certificationRunId = :certificationRunId', {
      certificationRunId: 7,
    });
    expect(builder.andWhere).toHaveBeenCalledWith('log.scenarioId = :scenarioId', {
      scenarioId: 20,
    });
  });

  it('joins the step and the user, the user by condition since it has no FK', async () => {
    await readLog();

    expect(builder.leftJoinAndSelect).toHaveBeenCalledWith('log.step', 'step');
    expect(builder.leftJoinAndMapOne).toHaveBeenCalledWith(
      'log.user',
      User,
      'user',
      'user.id = log.userId',
    );
  });

  it('orders newest first, then by entry id', async () => {
    await readLog();

    expect(builder.orderBy).toHaveBeenCalledWith('log.ranAt', 'DESC');
    expect(builder.addOrderBy).toHaveBeenCalledWith('log.stepRunLogId', 'DESC');
  });

  it('passes the page through', async () => {
    await readLog({ offset: 50, limit: 50 });

    expect(builder.offset).toHaveBeenCalledWith(50);
    expect(builder.limit).toHaveBeenCalledWith(50);
  });

  it('maps each entry and returns the total of the whole log', async () => {
    const result = await readLog();

    expect(result).toEqual({
      total: 120,
      items: [
        {
          entryId: 3,
          stepId: 101,
          stepName: 'Create student',
          status: 'failed',
          responseStatus: 400,
          ranAt: '2026-12-21T15:00:00.000Z',
          ranBy: 'Ann Vendor',
        },
      ],
    });
  });

  it.each([null, '   '])(
    'falls back to the step name when displayName is %p',
    async (displayName) => {
      builder.getManyAndCount.mockResolvedValue([
        [row({ step: { stepName: 'createStudent', displayName } })],
        1,
      ]);

      const result = await readLog();

      expect(result.items[0].stepName).toBe('createStudent');
    },
  );

  it('names a missing user as a former user', async () => {
    builder.getManyAndCount.mockResolvedValue([[row({ user: undefined, userId: 9 })], 1]);

    const result = await readLog();

    expect(result.items[0].ranBy).toBe(CERT_FORMER_USER_NAME);
  });
});
