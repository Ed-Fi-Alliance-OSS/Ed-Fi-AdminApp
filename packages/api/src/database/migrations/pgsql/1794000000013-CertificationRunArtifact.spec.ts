import 'reflect-metadata';
import { QueryRunner } from 'typeorm';
import { CertificationRunArtifact1794000000013 } from './1794000000013-CertificationRunArtifact';
import { runMigrationSmokeTest } from '../../../test/helpers/migration-smoke-test.helper';

runMigrationSmokeTest(CertificationRunArtifact1794000000013);

const run = async (direction: 'up' | 'down') => {
  const query = jest.fn().mockResolvedValue(undefined);
  await new CertificationRunArtifact1794000000013()[direction]({
    query,
  } as unknown as QueryRunner);
  return query.mock.calls.map(([sql]) => (sql as string).replace(/\s+/g, ' ').trim());
};

const createTable = async () =>
  (await run('up')).find((s) => s.startsWith('CREATE TABLE "cert"."certification_run_artifact" ('));

describe('CertificationRunArtifact1794000000013 (pgsql)', () => {
  it('up creates the artifact table with every column', async () => {
    const create = await createTable();

    for (const [column, type] of [
      ['certificationRunArtifactId', 'SERIAL NOT NULL'],
      ['certificationRunId', 'integer NOT NULL'],
      ['kind', 'character varying(50) NOT NULL'],
      ['assessmentName', "character varying(255) NOT NULL DEFAULT ''"],
      ['fileName', 'character varying(255) NOT NULL'],
      ['content', 'bytea NOT NULL'],
      ['parsedContent', 'jsonb NOT NULL'],
      ['uploadedById', 'integer'],
      ['uploadedAt', 'TIMESTAMP NOT NULL'],
    ]) {
      expect(create).toContain(`"${column}" ${type},`);
    }
  });

  it('up keeps one file per run, kind and assessment', async () => {
    expect(await createTable()).toContain(
      'CONSTRAINT "UQ_cert_certification_run_artifact_file" UNIQUE ("certificationRunId", "kind", "assessmentName")',
    );
  });

  it('up removes the files with their run', async () => {
    const create = await createTable();

    expect(create).toContain(
      'CONSTRAINT "PK_cert_certification_run_artifact" PRIMARY KEY ("certificationRunArtifactId")',
    );
    expect(create).toContain(
      'CONSTRAINT "FK_cert_certification_run_artifact_run" FOREIGN KEY ("certificationRunId") REFERENCES "cert"."certification_run"("certificationRunId") ON DELETE CASCADE',
    );
  });

  it('up has no foreign key on the uploader', async () => {
    const sql = await run('up');

    expect(sql.join(' ').match(/FOREIGN KEY \([^)]*\)/g)).toEqual([
      'FOREIGN KEY ("certificationRunId")',
    ]);
  });

  it('up adds a nullable detail to the run history', async () => {
    const alter = (await run('up')).find((s) =>
      s.startsWith('ALTER TABLE "cert"."certification_run_event" '),
    );

    expect(alter).toContain('ADD "detail" character varying(600)');
    expect(alter).not.toContain('NOT NULL');
  });

  it('down drops the history column and the table', async () => {
    expect(await run('down')).toEqual([
      'ALTER TABLE "cert"."certification_run_event" DROP COLUMN "detail"',
      'DROP TABLE "cert"."certification_run_artifact"',
    ]);
  });
});
