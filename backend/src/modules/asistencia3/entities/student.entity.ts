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

@Entity({ name: 'a3_students' })
@Index('uq_a3_students_qr_stable_code', ['qrStableCode'], { unique: true })
export class Student {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  id!: string;

  @Column({ type: 'varchar', length: 160 })
  fullName!: string;

  @Column({ type: 'varchar', length: 10 })
  grade!: string;

  @Column({ type: 'varchar', length: 10 })
  course!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email?: string | null;

  @Column({ type: 'varchar', length: 100 })
  qrStableCode!: string;

  @Column({ type: 'tinyint', width: 1, default: () => '1' })
  isActive!: boolean;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;

  @OneToMany(() => AsistenciaRecord, (record) => record.student)
  records!: AsistenciaRecord[];
}
