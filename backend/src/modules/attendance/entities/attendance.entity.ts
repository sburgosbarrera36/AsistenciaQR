import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { User } from '../../users/entities/user.entity';
import { AttendanceSource } from '../enums/attendance-source.enum';

@Entity({ name: 'attendance_records' })
@Index('uq_attendance_event_user', ['eventId', 'userId'], { unique: true })
@Index('idx_attendance_event_scanned_at', ['eventId', 'scannedAt'])
@Index('idx_attendance_user_scanned_at', ['userId', 'scannedAt'])
export class Attendance {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36 })
  eventId!: string;

  @Column({ type: 'varchar', length: 36 })
  userId!: string;

  // Si escanea un admin, guardamos su usuario para auditoria.
  @Column({ type: 'varchar', length: 36, nullable: true })
  scannedByUserId?: string | null;

  @Column({
    type: 'enum',
    enum: AttendanceSource,
    enumName: 'attendance_source_enum',
  })
  source!: AttendanceSource;

  @Column({ type: 'varchar', length: 120, nullable: true })
  deviceFingerprint?: string | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ipAddress?: string | null;

  @Column({ type: 'datetime' })
  scannedAt!: Date;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @ManyToOne(() => Event, (event) => event.attendances, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'eventId' })
  event!: Event;

  @ManyToOne(() => User, (user) => user.attendances, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'scannedByUserId' })
  scannedByUser?: User | null;
}
