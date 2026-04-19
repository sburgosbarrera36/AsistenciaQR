import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Asistencia3Controller } from './asistencia3.controller';
import { Asistencia3Service } from './asistencia3.service';
import { Teacher } from './entities/teacher.entity';
import { Student } from './entities/student.entity';
import { AsistenciaRecord } from './entities/asistencia-record.entity';
import { BulkImportLog } from './entities/bulk-import-log.entity';
import { Subject } from './entities/subject.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Teacher, Student, AsistenciaRecord, BulkImportLog, Subject])],
  controllers: [Asistencia3Controller],
  providers: [Asistencia3Service],
  exports: [Asistencia3Service],
})
export class Asistencia3Module {}
