import { MigrationInterface, QueryRunner } from 'typeorm';

export class CertificationRunArtifact1794000000013 implements MigrationInterface {
  name = 'CertificationRunArtifact1794000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE [cert].[certification_run_artifact] (
        [certificationRunArtifactId] INT IDENTITY(1,1) NOT NULL,
        [certificationRunId]         INT NOT NULL,
        [kind]                       NVARCHAR(50) NOT NULL,
        [assessmentName]             NVARCHAR(255) COLLATE Latin1_General_BIN2 NOT NULL DEFAULT '',
        [fileName]                   NVARCHAR(255) NOT NULL,
        [content]                    VARBINARY(MAX) NOT NULL,
        [parsedContent]              NVARCHAR(MAX) NOT NULL,
        [uploadedById]               INT NULL,
        [uploadedAt]                 datetime2 NOT NULL,
        CONSTRAINT [PK_cert_certification_run_artifact] PRIMARY KEY ([certificationRunArtifactId]),
        CONSTRAINT [UQ_cert_certification_run_artifact_file]
          UNIQUE ([certificationRunId], [kind], [assessmentName]),
        CONSTRAINT [FK_cert_certification_run_artifact_run]
          FOREIGN KEY ([certificationRunId])
          REFERENCES [cert].[certification_run]([certificationRunId]) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      ALTER TABLE [cert].[certification_run_event] ADD [detail] NVARCHAR(600) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE [cert].[certification_run_event] DROP COLUMN [detail]
    `);
    await queryRunner.query(`
      DROP TABLE [cert].[certification_run_artifact]
    `);
  }
}
