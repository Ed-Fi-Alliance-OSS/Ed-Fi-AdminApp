import { CertStepStatus } from '@edanalytics/models';
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { CertificationRun } from './cert-certification-run.entity';
import { ScenarioCatalog } from './cert-scenario-catalog.entity';
import { StepCatalog } from './cert-step-catalog.entity';

/** Append-only. userId has no FK, so a deleted user's entries never change. */
@Index('IDX_cert_step_run_log_run_scenario', ['certificationRunId', 'scenarioId', 'ranAt'])
@Entity({ schema: 'cert', name: 'step_run_log' })
export class StepRunLog {
  @PrimaryGeneratedColumn()
  stepRunLogId: number;

  @ManyToOne(() => CertificationRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'certificationRunId' })
  certificationRun: CertificationRun;

  @Column()
  certificationRunId: number;

  @ManyToOne(() => ScenarioCatalog, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'scenarioId' })
  scenario: ScenarioCatalog;

  @Column()
  scenarioId: number;

  @ManyToOne(() => StepCatalog, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'stepId' })
  step: StepCatalog;

  @Column()
  stepId: number;

  @Column({ type: 'varchar', length: 50 })
  status: CertStepStatus;

  /** HTTP status of the Ed-Fi API response; null when the request was never sent. */
  @Column({ type: 'int', nullable: true })
  responseStatus: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  artifactTag: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  artifactCommit: string | null;

  @Column()
  ranAt: Date;

  @Column({ type: 'int', nullable: true })
  userId: number | null;
}
