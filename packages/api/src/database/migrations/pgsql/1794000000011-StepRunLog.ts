import { MigrationInterface, QueryRunner } from 'typeorm';

// No FK on userId, so a deleted user's entries never change.
export class StepRunLog1794000000011 implements MigrationInterface {
  name = 'StepRunLog1794000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cert"."step_run_log" (
        "stepRunLogId"       SERIAL NOT NULL,
        "certificationRunId" integer NOT NULL,
        "scenarioId"         integer NOT NULL,
        "stepId"             integer NOT NULL,
        "status"             character varying(50) NOT NULL,
        "responseStatus"     integer,
        "ranAt"              TIMESTAMP NOT NULL,
        "userId"             integer,
        CONSTRAINT "PK_cert_step_run_log" PRIMARY KEY ("stepRunLogId"),
        CONSTRAINT "FK_cert_step_run_log_run"
          FOREIGN KEY ("certificationRunId")
          REFERENCES "cert"."certification_run"("certificationRunId") ON DELETE CASCADE,
        CONSTRAINT "FK_cert_step_run_log_scenario"
          FOREIGN KEY ("scenarioId")
          REFERENCES "cert"."scenario_catalog"("scenarioId") ON DELETE RESTRICT,
        CONSTRAINT "FK_cert_step_run_log_step"
          FOREIGN KEY ("stepId")
          REFERENCES "cert"."step_catalog"("stepId") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_cert_step_run_log_run_scenario" ON "cert"."step_run_log" ("certificationRunId", "scenarioId", "ranAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "cert"."IDX_cert_step_run_log_run_scenario"`);
    await queryRunner.query(`DROP TABLE "cert"."step_run_log"`);
  }
}
