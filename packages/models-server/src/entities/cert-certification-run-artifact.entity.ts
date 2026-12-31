import { CertRunArtifactKind, ParsedTable, ParsedWorkbook } from '@edanalytics/models';
import * as config from 'config';
import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { CertificationRun } from './cert-certification-run.entity';

@Unique('UQ_cert_certification_run_artifact_file', ['certificationRunId', 'kind', 'assessmentName'])
@Entity({ schema: 'cert', name: 'certification_run_artifact' })
export class CertificationRunArtifact {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_cert_certification_run_artifact' })
  certificationRunArtifactId: number;

  @ManyToOne(() => CertificationRun, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'certificationRunId',
    foreignKeyConstraintName: 'FK_cert_certification_run_artifact_run',
  })
  certificationRun: CertificationRun;

  @Column()
  certificationRunId: number;

  @Column({ type: String, length: 50 })
  kind: CertRunArtifactKind;

  @Column({ length: 255, default: '' })
  assessmentName: string;

  @Column({ length: 255 })
  fileName: string;

  @Column({
    type: config.DB_ENGINE === 'pgsql' ? 'bytea' : 'varbinary',
    length: config.DB_ENGINE === 'pgsql' ? undefined : 'MAX',
    select: false,
  })
  content: Buffer;

  @Column({ type: config.DB_ENGINE === 'pgsql' ? 'jsonb' : 'simple-json', select: false })
  parsedContent: ParsedWorkbook | ParsedTable;

  @Column({ type: 'int', nullable: true })
  uploadedById: number | null;

  @Column({ type: config.DB_ENGINE === 'pgsql' ? 'timestamp' : 'datetime2' })
  uploadedAt: Date;
}
