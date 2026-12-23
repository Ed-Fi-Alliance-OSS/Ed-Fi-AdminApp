import { MigrationInterface, QueryRunner } from 'typeorm';

export class StepArtifactVersion1794000000012 implements MigrationInterface {
  name = 'StepArtifactVersion1794000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "cert"."scenario_step"
        ADD "artifactTag" character varying(255),
        ADD "artifactCommit" character varying(40)
    `);
    await queryRunner.query(`
      ALTER TABLE "cert"."step_run_log"
        ADD "artifactTag" character varying(255),
        ADD "artifactCommit" character varying(40)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "cert"."step_run_log"
        DROP COLUMN "artifactTag",
        DROP COLUMN "artifactCommit"
    `);
    await queryRunner.query(`
      ALTER TABLE "cert"."scenario_step"
        DROP COLUMN "artifactTag",
        DROP COLUMN "artifactCommit"
    `);
  }
}
