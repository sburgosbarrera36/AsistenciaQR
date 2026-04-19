import 'dotenv/config';
import { DataSource } from 'typeorm';
import { Attendance } from '../modules/attendance/entities/attendance.entity';
import { AsistenciaRecord } from '../modules/asistencia3/entities/asistencia-record.entity';
import { BulkImportLog } from '../modules/asistencia3/entities/bulk-import-log.entity';
import { Student } from '../modules/asistencia3/entities/student.entity';
import { Subject } from '../modules/asistencia3/entities/subject.entity';
import { Teacher } from '../modules/asistencia3/entities/teacher.entity';
import { Event } from '../modules/events/entities/event.entity';
import { User } from '../modules/users/entities/user.entity';

export const AppDataSource = new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 3306),
  username: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'asistencia_qr',
  entities: [User, Event, Attendance, Teacher, Student, AsistenciaRecord, BulkImportLog, Subject],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: false,
});
