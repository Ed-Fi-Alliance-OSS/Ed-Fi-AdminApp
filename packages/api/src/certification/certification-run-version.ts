import { CERT_RUN_EVENT, CERT_RUN_STATUS, CertModel } from '@edanalytics/models';
import {
  CatalogVersion,
  CertificationRun,
  CertificationRunEvent,
} from '@edanalytics/models-server';
import { EntityManager, In, Not } from 'typeorm';

export type CatalogScope = { certificationType: CertModel; dataStandardVersion: string };

const MOVABLE_STATUSES = [CERT_RUN_STATUS.DRAFT, CERT_RUN_STATUS.CHANGES_REQUESTED];

// Earlier results stay saved under the old version's ids; the new version's scenarios start empty.
export const moveOpenRunsToActiveVersion = async (
  em: EntityManager,
  scope: CatalogScope,
  certificationRunId?: number,
): Promise<number[]> => {
  // Locked so this can't move runs back to a version a concurrent load deactivates. A wait on
  // that load finds no active version (PostgreSQL); callers run after their own commit, so the
  // load's own move, which runs after its commit, still sees their runs.
  const active = await em.getRepository(CatalogVersion).findOne({
    where: { ...scope, isActive: true },
    lock: { mode: 'pessimistic_write' },
  });
  if (!active) return [];

  const runs = await em.getRepository(CertificationRun).find({
    select: { certificationRunId: true, status: true, catalogVersionId: true },
    where: {
      ...(certificationRunId === undefined ? {} : { certificationRunId }),
      status: In(MOVABLE_STATUSES),
      catalogVersionId: Not(active.catalogVersionId),
      catalogVersion: scope,
    },
    order: { certificationRunId: 'ASC' },
  });

  const now = new Date();
  const movedIds: number[] = [];
  for (const run of runs) {
    // Guarded like transitionRun: a run changed since the read is left alone and gets no entry.
    const moved = await em.getRepository(CertificationRun).update(
      {
        certificationRunId: run.certificationRunId,
        status: run.status,
        catalogVersionId: run.catalogVersionId,
      },
      { catalogVersionId: active.catalogVersionId, updatedAt: now },
    );
    if (moved.affected !== 1) continue;
    await em.getRepository(CertificationRunEvent).insert({
      certificationRunId: run.certificationRunId,
      event: CERT_RUN_EVENT.VERSION_CHANGED,
      fromStatus: run.status,
      toStatus: run.status,
      catalogVersionId: active.catalogVersionId,
      userId: null,
      certificationRunCommentId: null,
      createdAt: now,
    });
    movedIds.push(run.certificationRunId);
  }
  return movedIds;
};
