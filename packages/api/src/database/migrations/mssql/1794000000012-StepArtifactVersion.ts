import { MigrationInterface, QueryRunner } from 'typeorm';

export class StepArtifactVersion1794000000012 implements MigrationInterface {
  name = 'StepArtifactVersion1794000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE [cert].[scenario_step] ADD
        [artifactTag] NVARCHAR(255) NULL,
        [artifactCommit] NVARCHAR(40) NULL
    `);
    await queryRunner.query(`
      ALTER TABLE [cert].[step_run_log] ADD
        [artifactTag] NVARCHAR(255) NULL,
        [artifactCommit] NVARCHAR(40) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE [cert].[step_run_log] DROP COLUMN [artifactTag], [artifactCommit]
    `);
    await queryRunner.query(`
      ALTER TABLE [cert].[scenario_step] DROP COLUMN [artifactTag], [artifactCommit]
    `);
  }
}
