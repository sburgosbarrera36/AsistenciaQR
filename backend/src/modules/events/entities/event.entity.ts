import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Attendance } from '../../attendance/entities/attendance.entity';

@Entity({ name: 'events' })
@Check('chk_events_ends_after_starts', 'endsAt > startsAt')
@Index('idx_events_time_window', ['startsAt', 'endsAt'])
@Index('uq_events_public_code', ['publicCode'], { unique: true })
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ type: 'datetime' })
  startsAt!: Date;

  @Column({ type: 'datetime' })
  endsAt!: Date;

  // Codigo publico corto para identificar el evento en UI o enlaces.
  @Column({ type: 'varchar', length: 40 })
  publicCode!: string;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;

  @OneToMany(() => Attendance, (attendance) => attendance.event)
  attendances!: Attendance[];
}
