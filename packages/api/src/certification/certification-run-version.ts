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
  const active = await em.getRepository(CatalogVersion).findOne({
    where: { ...scope, isActive: true },
  });
  if (!active) return [];

  const notOnActive = Not(active.catalogVersionId);
  const runs = await em.getRepository(CertificationRun).find({
    select: { certificationRunId: true, status: true },
    where: {
      ...(certificationRunId === undefined ? {} : { certificationRunId }),
      status: In(MOVABLE_STATUSES),
      catalogVersionId: notOnActive,
      catalogVersion: scope,
    },
    order: { certificationRunId: 'ASC' },
  });
  if (runs.length === 0) return [];

  const runIds = runs.map((run) => run.certificationRunId);
  const now = new Date();
  await em
    .getRepository(CertificationRun)
    .update(
      {
        certificationRunId: In(runIds),
        status: In(MOVABLE_STATUSES),
        catalogVersionId: notOnActive,
      },
      { catalogVersionId: active.catalogVersionId, updatedAt: now },
    );
  await em.getRepository(CertificationRunEvent).insert(
    runs.map((run) => ({
      certificationRunId: run.certificationRunId,
      event: CERT_RUN_EVENT.VERSION_CHANGED,
      fromStatus: run.status,
      toStatus: run.status,
      catalogVersionId: active.catalogVersionId,
      userId: null,
      certificationRunCommentId: null,
      createdAt: now,
    })),
  );
  return runIds;
};
