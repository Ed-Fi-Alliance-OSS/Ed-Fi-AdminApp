import { MigrationInterface, QueryRunner } from 'typeorm';

export class CertificationRunArtifact1794000000013 implements MigrationInterface {
  name = 'CertificationRunArtifact1794000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cert"."certification_run_artifact" (
        "certificationRunArtifactId" SERIAL NOT NULL,
        "certificationRunId"         integer NOT NULL,
        "kind"                       character varying(50) NOT NULL,
        "assessmentName"             character varying(255) NOT NULL DEFAULT '',
        "fileName"                   character varying(255) NOT NULL,
        "content"                    bytea NOT NULL,
        "parsedContent"              jsonb NOT NULL,
        "uploadedById"               integer,
        "uploadedAt"                 TIMESTAMP NOT NULL,
        CONSTRAINT "PK_cert_certification_run_artifact" PRIMARY KEY ("certificationRunArtifactId"),
        CONSTRAINT "UQ_cert_certification_run_artifact_file"
          UNIQUE ("certificationRunId", "kind", "assessmentName"),
        CONSTRAINT "FK_cert_certification_run_artifact_run"
          FOREIGN KEY ("certificationRunId")
          REFERENCES "cert"."certification_run"("certificationRunId") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "cert"."certification_run_event" ADD "detail" character varying(600)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "cert"."certification_run_event" DROP COLUMN "detail"
    `);
    await queryRunner.query(`
      DROP TABLE "cert"."certification_run_artifact"
    `);
  }
}
