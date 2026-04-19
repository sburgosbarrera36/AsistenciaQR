import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Student } from './student.entity';
import { Teacher } from './teacher.entity';

@Entity({ name: 'a3_attendance_records' })
@Index('uq_a3_attendance_subject_date_student_teacher', ['subject', 'attendanceDate', 'studentId', 'teacherId'], {
  unique: true,
})
@Index('idx_a3_attendance_subject_date', ['subject', 'attendanceDate'])
export class AsistenciaRecord {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  subject!: string;

  @Column({ type: 'date' })
  attendanceDate!: string;

  @Column({ type: 'varchar', length: 40 })
  studentId!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  teacherId?: string | null;

  @Column({ type: 'enum', enum: ['Presente', 'Ausente', 'Tardanza'] })
  status!: 'Presente' | 'Ausente' | 'Tardanza';

  @Column({ type: 'enum', enum: ['scan', 'manual'], default: 'manual' })
  source!: 'scan' | 'manual';

  @Column({ type: 'datetime' })
  markedAt!: Date;

  @Column({ type: 'varchar', length: 255, nullable: true })
  notes?: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @ManyToOne(() => Student, (student) => student.records, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'studentId' })
  student!: Student;

  @ManyToOne(() => Teacher, (teacher) => teacher.records, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'teacherId' })
  teacher?: Teacher | null;
}
