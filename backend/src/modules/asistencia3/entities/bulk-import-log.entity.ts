import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'a3_bulk_import_logs' })
@Index('idx_a3_bulk_import_logs_created_at', ['createdAt'])
export class BulkImportLog {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id!: string;

  @Column({ type: 'enum', enum: ['students', 'teachers'] })
  entityType!: 'students' | 'teachers';

  @Column({ type: 'enum', enum: ['import', 'export'] })
  operation!: 'import' | 'export';

  @Column({ type: 'varchar', length: 255, nullable: true })
  filename!: string | null;

  @Column({ type: 'int', default: 0 })
  createdCount!: number;

  @Column({ type: 'int', default: 0 })
  updatedCount!: number;

  @Column({ type: 'int', default: 0 })
  skippedCount!: number;

  @Column({ type: 'int', default: 0 })
  totalCount!: number;

  @Column({ type: 'enum', enum: ['success', 'partial', 'error'], default: 'success' })
  status!: 'success' | 'partial' | 'error';

  @Column({ type: 'text', nullable: true })
  errorsJson!: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  performedByTeacherId!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes!: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}
