import { MigrationInterface, QueryRunner } from 'typeorm';

// No FK on userId, so a deleted user's entries never change.
export class StepRunLog1794000000011 implements MigrationInterface {
  name = 'StepRunLog1794000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE [cert].[step_run_log] (
        [stepRunLogId]       INT IDENTITY(1,1) NOT NULL,
        [certificationRunId] INT NOT NULL,
        [scenarioId]         INT NOT NULL,
        [stepId]             INT NOT NULL,
        [status]             NVARCHAR(50) NOT NULL,
        [responseStatus]     INT NULL,
        [ranAt]              datetime2 NOT NULL,
        [userId]             INT NULL,
        CONSTRAINT [PK_cert_step_run_log] PRIMARY KEY ([stepRunLogId]),
        CONSTRAINT [FK_cert_step_run_log_run]
          FOREIGN KEY ([certificationRunId])
          REFERENCES [cert].[certification_run]([certificationRunId]) ON DELETE CASCADE,
        CONSTRAINT [FK_cert_step_run_log_scenario]
          FOREIGN KEY ([scenarioId])
          REFERENCES [cert].[scenario_catalog]([scenarioId]) ON DELETE NO ACTION,
        CONSTRAINT [FK_cert_step_run_log_step]
          FOREIGN KEY ([stepId])
          REFERENCES [cert].[step_catalog]([stepId]) ON DELETE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX [IDX_cert_step_run_log_run_scenario] ON [cert].[step_run_log] ([certificationRunId], [scenarioId], [ranAt])`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX [IDX_cert_step_run_log_run_scenario] ON [cert].[step_run_log]`,
    );
    await queryRunner.query(`DROP TABLE [cert].[step_run_log]`);
  }
}
