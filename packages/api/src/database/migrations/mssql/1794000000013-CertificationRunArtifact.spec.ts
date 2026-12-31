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
  (await run('up')).find((s) => s.startsWith('CREATE TABLE [cert].[certification_run_artifact] ('));

describe('CertificationRunArtifact1794000000013 (mssql)', () => {
  it('up creates the artifact table with every column', async () => {
    const create = await createTable();

    for (const [column, type] of [
      ['certificationRunArtifactId', 'INT IDENTITY(1,1) NOT NULL'],
      ['certificationRunId', 'INT NOT NULL'],
      ['kind', 'NVARCHAR(50) NOT NULL'],
      ['assessmentName', "NVARCHAR(255) COLLATE Latin1_General_BIN2 NOT NULL DEFAULT ''"],
      ['fileName', 'NVARCHAR(255) NOT NULL'],
      ['content', 'VARBINARY(MAX) NOT NULL'],
      ['parsedContent', 'NVARCHAR(MAX) NOT NULL'],
      ['uploadedById', 'INT NULL'],
      ['uploadedAt', 'datetime2 NOT NULL'],
    ]) {
      expect(create).toContain(`[${column}] ${type},`);
    }
  });

  it('up keeps one file per run, kind and assessment', async () => {
    expect(await createTable()).toContain(
      'CONSTRAINT [UQ_cert_certification_run_artifact_file] UNIQUE ([certificationRunId], [kind], [assessmentName])',
    );
  });

  it('up removes the files with their run', async () => {
    const create = await createTable();

    expect(create).toContain(
      'CONSTRAINT [PK_cert_certification_run_artifact] PRIMARY KEY ([certificationRunArtifactId])',
    );
    expect(create).toContain(
      'CONSTRAINT [FK_cert_certification_run_artifact_run] FOREIGN KEY ([certificationRunId]) REFERENCES [cert].[certification_run]([certificationRunId]) ON DELETE CASCADE',
    );
  });

  it('up has no foreign key on the uploader', async () => {
    const sql = await run('up');

    expect(sql.join(' ').match(/FOREIGN KEY \([^)]*\)/g)).toEqual([
      'FOREIGN KEY ([certificationRunId])',
    ]);
  });

  it('up adds a nullable detail to the run history', async () => {
    const alter = (await run('up')).find((s) =>
      s.startsWith('ALTER TABLE [cert].[certification_run_event] '),
    );

    expect(alter).toContain('ADD [detail] NVARCHAR(600) NULL');
    expect(alter).not.toContain('NOT NULL');
  });

  it('down drops the history column and the table', async () => {
    expect(await run('down')).toEqual([
      'ALTER TABLE [cert].[certification_run_event] DROP COLUMN [detail]',
      'DROP TABLE [cert].[certification_run_artifact]',
    ]);
  });
});
