import 'reflect-metadata';
import { QueryRunner } from 'typeorm';
import { StepArtifactVersion1794000000012 } from './1794000000012-StepArtifactVersion';
import { runMigrationSmokeTest } from '../../../test/helpers/migration-smoke-test.helper';

runMigrationSmokeTest(StepArtifactVersion1794000000012);

const run = async (direction: 'up' | 'down') => {
  const query = jest.fn().mockResolvedValue(undefined);
  await new StepArtifactVersion1794000000012()[direction]({
    query,
  } as unknown as QueryRunner);
  return query.mock.calls.map(([sql]) => sql as string);
};

describe('StepArtifactVersion1794000000012 (pgsql)', () => {
  it('up adds nullable artifactTag and artifactCommit to scenario_step and step_run_log', async () => {
    const sql = await run('up');

    for (const table of ['"cert"."scenario_step"', '"cert"."step_run_log"']) {
      const alter = sql.find((s) => s.includes(`ALTER TABLE ${table}`));
      expect(alter).toContain('"artifactTag" character varying(255)');
      expect(alter).toContain('"artifactCommit" character varying(40)');
      expect(alter).not.toContain('NOT NULL');
    }
  });

  it('up does not backfill any rows', async () => {
    const sql = await run('up');

    expect(sql.some((s) => /\b(INSERT|UPDATE)\b/i.test(s))).toBe(false);
  });

  it('down drops both columns from both tables', async () => {
    const sql = await run('down');

    for (const table of ['"cert"."scenario_step"', '"cert"."step_run_log"']) {
      const drop = sql.find((s) => s.includes(`ALTER TABLE ${table}`));
      expect(drop).toContain('DROP COLUMN "artifactTag"');
      expect(drop).toContain('DROP COLUMN "artifactCommit"');
    }
  });
});
