import 'dotenv/config';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { Asistencia3Module } from './modules/asistencia3/asistencia3.module';
import { EventsModule } from './modules/events/events.module';
import { UsersModule } from './modules/users/users.module';
import { Attendance } from './modules/attendance/entities/attendance.entity';
import { AsistenciaRecord } from './modules/asistencia3/entities/asistencia-record.entity';
import { BulkImportLog } from './modules/asistencia3/entities/bulk-import-log.entity';
import { Student } from './modules/asistencia3/entities/student.entity';
import { Subject } from './modules/asistencia3/entities/subject.entity';
import { Teacher } from './modules/asistencia3/entities/teacher.entity';
import { Event } from './modules/events/entities/event.entity';
import { User } from './modules/users/entities/user.entity';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 3306),
      username: process.env.DB_USER ?? 'root',
      password: process.env.DB_PASSWORD ?? '1234',
      database: process.env.DB_NAME ?? 'asistencia_qr',
      entities: [User, Event, Attendance, Teacher, Student, AsistenciaRecord, BulkImportLog, Subject],
      synchronize: false,
      logging: false,
    }),
    UsersModule,
    EventsModule,
    AttendanceModule,
    Asistencia3Module,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
