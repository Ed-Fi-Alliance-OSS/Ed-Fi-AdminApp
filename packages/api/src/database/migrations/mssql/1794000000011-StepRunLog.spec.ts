import 'reflect-metadata';
import { QueryRunner } from 'typeorm';
import { StepRunLog1794000000011 } from './1794000000011-StepRunLog';
import { runMigrationSmokeTest } from '../../../test/helpers/migration-smoke-test.helper';

runMigrationSmokeTest(StepRunLog1794000000011);

const run = async (direction: 'up' | 'down') => {
  const query = jest.fn().mockResolvedValue(undefined);
  await new StepRunLog1794000000011()[direction]({
    query,
  } as unknown as QueryRunner);
  return query.mock.calls.map(([sql]) => sql as string);
};

describe('StepRunLog1794000000011 (mssql)', () => {
  it('up creates the step log table with cascading run and no-action catalog FKs', async () => {
    const sql = await run('up');

    const create = sql.find(
      (s) => s.includes('[cert].[step_run_log]') && s.includes('CREATE TABLE'),
    );
    expect(create).toContain('FK_cert_step_run_log_run');
    expect(create).toContain('ON DELETE CASCADE');
    expect(create).toContain('FK_cert_step_run_log_scenario');
    expect(create).toContain('FK_cert_step_run_log_step');
    expect(create).toContain('ON DELETE NO ACTION');
    expect(create).not.toContain('REFERENCES [user]');
  });

  it('up creates the run and scenario index', async () => {
    const sql = await run('up');

    expect(
      sql.find(
        (s) => s.includes('CREATE INDEX') && s.includes('IDX_cert_step_run_log_run_scenario'),
      ),
    ).toBeDefined();
  });

  it('up does not backfill any rows', async () => {
    const sql = await run('up');

    expect(sql.some((s) => /\bINSERT\b/i.test(s))).toBe(false);
  });

  it('down drops the index before the table', async () => {
    const sql = await run('down');
    const index = sql.findIndex((s) => s.includes('DROP INDEX'));
    const table = sql.findIndex((s) => s.includes('DROP TABLE [cert].[step_run_log]'));
    expect(index).toBeGreaterThanOrEqual(0);
    expect(table).toBeGreaterThan(index);
  });
});
