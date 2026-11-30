import { MigrationInterface, QueryRunner } from 'typeorm';

export class CatalogCertificationType1794000000008 implements MigrationInterface {
  name = 'CatalogCertificationType1794000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cert"."catalog_version" ADD "certificationType" character varying(20) NOT NULL DEFAULT 'SIS'`,
    );
    await queryRunner.query(`DROP INDEX "cert"."UQ_cert_catalog_version_artifact_dataStandard"`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_cert_catalog_version_type_artifact_dataStandard"
      ON "cert"."catalog_version" ("certificationType", "artifactVersion", "dataStandardVersion")
    `);
    await queryRunner.query(`
      ALTER TABLE "cert"."scenario_catalog"
        ADD "pathGroup" character varying(100),
        ADD "pathChoice" integer,
        ADD "needs" text,
        ADD "provides" text
    `);
    await queryRunner.query(`
      ALTER TABLE "cert"."step_catalog"
        ADD "isOptional" boolean NOT NULL DEFAULT false,
        ADD "pathGroup" character varying(100),
        ADD "pathChoice" integer
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "cert"."step_catalog"
        DROP COLUMN "pathChoice",
        DROP COLUMN "pathGroup",
        DROP COLUMN "isOptional"
    `);
    await queryRunner.query(`
      ALTER TABLE "cert"."scenario_catalog"
        DROP COLUMN "provides",
        DROP COLUMN "needs",
        DROP COLUMN "pathChoice",
        DROP COLUMN "pathGroup"
    `);
    await queryRunner.query(
      `DROP INDEX "cert"."UQ_cert_catalog_version_type_artifact_dataStandard"`,
    );
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_cert_catalog_version_artifact_dataStandard"
      ON "cert"."catalog_version" ("artifactVersion", "dataStandardVersion")
    `);
    await queryRunner.query(`ALTER TABLE "cert"."catalog_version" DROP COLUMN "certificationType"`);
  }
}
