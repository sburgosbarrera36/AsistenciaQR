import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AsistenciaRecord } from './asistencia-record.entity';

@Entity({ name: 'a3_teachers' })
@Index('uq_a3_teachers_username', ['username'], { unique: true })
export class Teacher {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id!: string;

  @Column({ type: 'varchar', length: 160 })
  fullName!: string;

  @Column({ type: 'varchar', length: 80 })
  username!: string;

  @Column({ type: 'varchar', length: 120 })
  password!: string;

  @Column({ type: 'enum', enum: ['admin', 'ia_ie', 'profesor'] })
  role!: 'admin' | 'ia_ie' | 'profesor';

  @Column({ type: 'text', default: '[]' })
  subjectsJson!: string;

  @Column({ type: 'text', nullable: true })
  assignedGradesJson!: string | null;

  @Column({ type: 'tinyint', width: 1, default: () => '1' })
  isActive!: boolean;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;

  @OneToMany(() => AsistenciaRecord, (record) => record.teacher)
  records!: AsistenciaRecord[];
}
