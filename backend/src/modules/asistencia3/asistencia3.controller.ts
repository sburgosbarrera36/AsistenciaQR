import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Param,
  Post,
  Query,
  Headers,
} from '@nestjs/common';
import { Asistencia3Service } from './asistencia3.service';
import { LoginA3Dto } from './dto/login-a3.dto';
import { CreateTeacherA3Dto } from './dto/create-teacher-a3.dto';
import { CreateStudentA3Dto } from './dto/create-student-a3.dto';
import { MarkAttendanceA3Dto } from './dto/mark-attendance-a3.dto';
import { AssignTeacherSubjectA3Dto } from './dto/assign-teacher-subject-a3.dto';
import { AssignTeacherGradeA3Dto } from './dto/assign-teacher-grade-a3.dto';

@Controller('asistencia3')
export class Asistencia3Controller {
  constructor(private readonly service: Asistencia3Service) {}

  @Post('auth/login')
  login(@Body() body: LoginA3Dto): Promise<Record<string, unknown>> {
    return this.service.login(body);
  }

  @Get('teachers')
  listTeachers(): Promise<Record<string, unknown>[]> {
    return this.service.listTeachers();
  }

  @Get('subjects')
  listSubjects(): Promise<Record<string, unknown>[]> {
    return this.service.listSubjects();
  }

  @Get('periods')
  listPeriodConfigs(
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.service.listPeriodConfigs(teacherId);
  }

  @Patch('periods')
  updatePeriodConfigs(
    @Body('periods') periods: unknown,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.service.updatePeriodConfigs(periods, teacherId);
  }

  @Post('subjects')
  createSubject(
    @Body('nombre') nombre: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.createSubject(nombre, teacherId);
  }

  @Delete('subjects/:subjectName')
  deleteSubject(
    @Param('subjectName') subjectName: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ deleted: boolean }> {
    return this.service.deleteSubject(subjectName, teacherId);
  }

  @Post('teachers')
  createTeacher(
    @Body() body: CreateTeacherA3Dto,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.createTeacher(body, teacherId);
  }

  @Delete('teachers/:id')
  deleteTeacher(
    @Param('id') id: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ deleted: boolean }> {
    return this.service.deleteTeacher(id, teacherId);
  }

  @Patch('teachers/:id/subjects')
  assignTeacherSubject(
    @Param('id') id: string,
    @Body() body: AssignTeacherSubjectA3Dto,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.assignSubjectToTeacher(id, body.asignatura, teacherId);
  }

  @Patch('teachers/:id/subjects/remove')
  removeTeacherSubject(
    @Param('id') id: string,
    @Body() body: AssignTeacherSubjectA3Dto,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.removeSubjectFromTeacher(id, body.asignatura, teacherId);
  }

  @Patch('teachers/:id/grades')
  assignTeacherGrade(
    @Param('id') id: string,
    @Body() body: AssignTeacherGradeA3Dto,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.assignGradeToTeacher(id, body.grado, teacherId);
  }

  @Patch('teachers/:id/grades/remove')
  removeTeacherGrade(
    @Param('id') id: string,
    @Body() body: AssignTeacherGradeA3Dto,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.removeGradeFromTeacher(id, body.grado, teacherId);
  }

  @Get('students')
  listStudents(
    @Query('grado') grado?: string,
    @Query('curso') curso?: string,
    @Query('teacherId') teacherId?: string,
    @Headers('x-teacher-id') requesterTeacherId?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.service.listStudents(grado, curso, teacherId ?? requesterTeacherId);
  }

  @Post('students')
  createStudent(
    @Body() body: CreateStudentA3Dto,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.createStudent(body, teacherId);
  }

  @Delete('students/:id')
  deleteStudent(
    @Param('id') id: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ deleted: boolean }> {
    return this.service.deleteStudent(id, teacherId);
  }

  @Get('bulk-imports')
  listBulkImports(
    @Headers('x-teacher-id') teacherId?: string,
    @Query('limit') limit?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.service.listBulkImportLogs(teacherId, Number(limit ?? 50));
  }

  @Get('bulk-imports/:id')
  getBulkImport(
    @Param('id') id: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.getBulkImportLog(id, teacherId);
  }

  @Patch('bulk-imports/:id')
  updateBulkImport(
    @Param('id') id: string,
    @Body('notes') notes: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.updateBulkImportLog(id, notes, teacherId);
  }

  @Delete('bulk-imports/:id')
  deleteBulkImport(
    @Param('id') id: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ deleted: boolean }> {
    return this.service.deleteBulkImportLog(id, teacherId);
  }

  @Get('students/export')
  exportStudents(
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ filename: string; csv: string; total: number; logId: string }> {
    return this.service.exportStudentsCsv(teacherId);
  }

  @Post('students/import')
  importStudents(
    @Body('csv') csv: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ created: number; updated: number; skipped: number; total: number; errors: string[]; logId: string }> {
    return this.service.importStudentsCsv(csv, teacherId);
  }

  @Get('teachers/export')
  exportTeachers(
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ filename: string; csv: string; total: number; logId: string }> {
    return this.service.exportTeachersCsv(teacherId);
  }

  @Post('teachers/import')
  importTeachers(
    @Body('csv') csv: string,
    @Headers('x-teacher-id') teacherId?: string,
  ): Promise<{ created: number; updated: number; skipped: number; total: number; errors: string[]; logId: string }> {
    return this.service.importTeachersCsv(csv, teacherId);
  }

  @Post('attendance/mark')
  markAttendance(
    @Body() body: MarkAttendanceA3Dto,
    @Headers('x-teacher-id') requesterTeacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.markAttendance({
      ...body,
      teacherId: body.teacherId ?? requesterTeacherId,
    });
  }

  @Get('attendance/day')
  dayAttendance(
    @Query('subject') subject: string,
    @Query('date') date: string,
    @Query('grado') grado?: string,
    @Query('curso') curso?: string,
    @Query('teacherId') teacherId?: string,
    @Headers('x-teacher-id') requesterTeacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.dayAttendance(subject, date, grado, curso, teacherId ?? requesterTeacherId);
  }

  @Get('attendance/week')
  weekAttendance(
    @Query('subject') subject: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('teacherId') teacherId?: string,
    @Headers('x-teacher-id') requesterTeacherId?: string,
  ): Promise<Record<string, unknown>> {
    return this.service.weekAttendance(subject, startDate, endDate, teacherId ?? requesterTeacherId);
  }
}
