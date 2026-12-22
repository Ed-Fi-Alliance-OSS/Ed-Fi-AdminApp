import 'reflect-metadata';
import {
  CatalogVersion,
  CertificationRun,
  CertificationRunEvent,
  StepRunLog,
} from '@edanalytics/models-server';
import { In, Not } from 'typeorm';
import { moveOpenRunsToActiveVersion } from './certification-run-version';

const SIS_V5 = { certificationType: 'SIS' as const, dataStandardVersion: 'v5' };
const ACTIVE_ID = 9;

describe('moveOpenRunsToActiveVersion', () => {
  let findOne: jest.Mock;
  let find: jest.Mock;
  let update: jest.Mock;
  let insert: jest.Mock;
  let em: { getRepository: jest.Mock };

  beforeEach(() => {
    findOne = jest.fn().mockResolvedValue({ catalogVersionId: ACTIVE_ID });
    find = jest.fn().mockResolvedValue([
      { certificationRunId: 3, status: 'DRAFT', catalogVersionId: 4 },
      { certificationRunId: 5, status: 'CHANGES_REQUESTED', catalogVersionId: 4 },
    ]);
    update = jest.fn().mockResolvedValue({ affected: 1 });
    insert = jest.fn().mockResolvedValue({});
    em = {
      getRepository: jest.fn((entity) => {
        if (entity === CatalogVersion) return { findOne };
        if (entity === CertificationRun) return { find, update };
        if (entity === CertificationRunEvent) return { insert };
        throw new Error('unexpected repository');
      }),
    };
  });

  it('looks up and locks the active version of the certification type and data standard', async () => {
    await moveOpenRunsToActiveVersion(em as never, SIS_V5);
    expect(findOne).toHaveBeenCalledWith({
      where: { certificationType: 'SIS', dataStandardVersion: 'v5', isActive: true },
      lock: { mode: 'pessimistic_write' },
    });
  });

  it('moves each DRAFT and CHANGES_REQUESTED run, guarded by the status and version it was read with', async () => {
    await expect(moveOpenRunsToActiveVersion(em as never, SIS_V5)).resolves.toEqual([3, 5]);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenNthCalledWith(
      1,
      { certificationRunId: 3, status: 'DRAFT', catalogVersionId: 4 },
      { catalogVersionId: ACTIVE_ID, updatedAt: expect.any(Date) },
    );
    expect(update).toHaveBeenNthCalledWith(
      2,
      { certificationRunId: 5, status: 'CHANGES_REQUESTED', catalogVersionId: 4 },
      { catalogVersionId: ACTIVE_ID, updatedAt: expect.any(Date) },
    );
  });

  it('records one system VERSION_CHANGED event per moved run, keeping its status', async () => {
    await moveOpenRunsToActiveVersion(em as never, SIS_V5);
    const [, changes] = update.mock.calls[0];
    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenNthCalledWith(1, {
      certificationRunId: 3,
      event: 'VERSION_CHANGED',
      fromStatus: 'DRAFT',
      toStatus: 'DRAFT',
      catalogVersionId: ACTIVE_ID,
      userId: null,
      certificationRunCommentId: null,
      createdAt: changes.updatedAt,
    });
    expect(insert).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        certificationRunId: 5,
        fromStatus: 'CHANGES_REQUESTED',
        toStatus: 'CHANGES_REQUESTED',
      }),
    );
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(insert.mock.invocationCallOrder[0]);
  });

  it('skips a run that changed after it was read, recording nothing for it', async () => {
    update.mockResolvedValueOnce({ affected: 0 }).mockResolvedValueOnce({ affected: 1 });
    await expect(moveOpenRunsToActiveVersion(em as never, SIS_V5)).resolves.toEqual([5]);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ certificationRunId: 5 }));
  });

  it('selects only open runs of the same type and data standard not on the active version', async () => {
    await moveOpenRunsToActiveVersion(em as never, SIS_V5);
    expect(find).toHaveBeenCalledWith({
      select: { certificationRunId: true, status: true, catalogVersionId: true },
      where: {
        status: In(['DRAFT', 'CHANGES_REQUESTED']),
        catalogVersionId: Not(ACTIVE_ID),
        catalogVersion: { certificationType: 'SIS', dataStandardVersion: 'v5' },
      },
      order: { certificationRunId: 'ASC' },
    });
  });

  it('restricts the move to one run when given', async () => {
    await moveOpenRunsToActiveVersion(em as never, SIS_V5, 3);
    expect(find.mock.calls[0][0].where).toMatchObject({ certificationRunId: 3 });
  });

  it('moves nothing when no version is active for the scope', async () => {
    findOne.mockResolvedValue(null);
    await expect(moveOpenRunsToActiveVersion(em as never, SIS_V5)).resolves.toEqual([]);
    expect(find).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('writes nothing when every open run is already on the active version', async () => {
    find.mockResolvedValue([]);
    await expect(moveOpenRunsToActiveVersion(em as never, SIS_V5)).resolves.toEqual([]);
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('leaves the step log alone', async () => {
    await moveOpenRunsToActiveVersion(em as never, SIS_V5);
    expect(em.getRepository).not.toHaveBeenCalledWith(StepRunLog);
  });

  it('never writes the run status or statusChangedAt', async () => {
    await moveOpenRunsToActiveVersion(em as never, SIS_V5);
    const [, changes] = update.mock.calls[0];
    expect(changes).not.toHaveProperty('status');
    expect(changes).not.toHaveProperty('statusChangedAt');
  });
});
