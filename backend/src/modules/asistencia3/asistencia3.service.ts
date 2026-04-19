import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Teacher } from './entities/teacher.entity';
import { Student } from './entities/student.entity';
import { AsistenciaRecord } from './entities/asistencia-record.entity';
import { BulkImportLog } from './entities/bulk-import-log.entity';
import { Subject } from './entities/subject.entity';
import { LoginA3Dto } from './dto/login-a3.dto';
import { CreateTeacherA3Dto } from './dto/create-teacher-a3.dto';
import { CreateStudentA3Dto } from './dto/create-student-a3.dto';
import { MarkAttendanceA3Dto } from './dto/mark-attendance-a3.dto';

type InstitutionalPeriodKey = 'p1' | 'p2' | 'p3' | 'p4';

interface InstitutionalPeriod {
  key: InstitutionalPeriodKey;
  label: string;
  startDate: string;
  endDate: string;
}

@Injectable()
export class Asistencia3Service {
  constructor(
    @InjectRepository(Teacher)
    private readonly teacherRepository: Repository<Teacher>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(AsistenciaRecord)
    private readonly recordRepository: Repository<AsistenciaRecord>,
    @InjectRepository(BulkImportLog)
    private readonly bulkImportRepository: Repository<BulkImportLog>,
    @InjectRepository(Subject)
    private readonly subjectRepository: Repository<Subject>,
    private readonly dataSource: DataSource,
  ) {}

  async login(dto: LoginA3Dto): Promise<Record<string, unknown>> {
    await this.ensureTeacherRoleEnumSupportsIaIe();
    await this.ensureDefaultTeachers();

    const teacher = await this.teacherRepository.findOne({
      where: { username: dto.user, password: dto.pass, isActive: true },
    });

    if (!teacher) {
      throw new UnauthorizedException('Usuario o contraseña incorrectos.');
    }

    return this.mapTeacher(teacher);
  }

  async listTeachers(): Promise<Record<string, unknown>[]> {
    await this.ensureTeacherRoleEnumSupportsIaIe();
    await this.ensureDefaultTeachers();
    await this.ensureSubjectsTable();
    await this.syncSubjectCatalogFromTeachers();
    const teachers = await this.teacherRepository.find({
      where: { isActive: true },
      order: { fullName: 'ASC' },
    });
    const records = await this.recordRepository.find({
      order: { markedAt: 'DESC' },
    });

    return teachers.map((teacher) => this.mapTeacher(teacher, this.buildAttendanceSummary(teacher, records)));
  }

  async listSubjects(): Promise<Record<string, unknown>[]> {
    await this.ensureSubjectsTable();
    await this.syncSubjectCatalogFromTeachers();
    const subjects = await this.subjectRepository.find({
      where: { isActive: true },
      order: { name: 'ASC' },
    });
    return subjects.map((item) => ({ id: item.id, nombre: item.name }));
  }

  async listPeriodConfigs(teacherId?: string): Promise<Record<string, unknown>[]> {
    await this.ensureAuthenticatedTeacher(teacherId);
    await this.ensurePeriodConfigTable();
    const periods = await this.getInstitutionalPeriods();
    return periods.map((item) => ({
      key: item.key,
      label: item.label,
      startDate: item.startDate,
      endDate: item.endDate,
    }));
  }

  async updatePeriodConfigs(periodsInput: unknown, teacherId?: string): Promise<Record<string, unknown>[]> {
    await this.ensureManagementTeacher(teacherId);
    await this.ensurePeriodConfigTable();
    const periods = this.validateInstitutionalPeriods(periodsInput);

    await this.dataSource.query(
      `
        INSERT INTO a3_period_config (id, periodsJson, updatedByTeacherId)
        VALUES ('default', ?, ?)
        ON DUPLICATE KEY UPDATE
          periodsJson = VALUES(periodsJson),
          updatedByTeacherId = VALUES(updatedByTeacherId),
          updatedAt = CURRENT_TIMESTAMP
      `,
      [JSON.stringify(periods), teacherId ?? null],
    );

    return periods.map((item) => ({
      key: item.key,
      label: item.label,
      startDate: item.startDate,
      endDate: item.endDate,
    }));
  }

  async createSubject(subjectName: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureSubjectsTable();
    const cleanName = this.normalizeSubjectName(subjectName);

    if (cleanName.length < 2) {
      throw new BadRequestException('La asignatura debe tener al menos 2 caracteres.');
    }

    const existing = await this.subjectRepository.findOne({ where: { name: cleanName } });
    if (existing) {
      if (!existing.isActive) {
        existing.isActive = true;
        await this.subjectRepository.save(existing);
      }
      return { id: existing.id, nombre: existing.name };
    }

    const created = this.subjectRepository.create({
      id: randomUUID(),
      name: cleanName,
      isActive: true,
    });
    const saved = await this.subjectRepository.save(created);
    return { id: saved.id, nombre: saved.name };
  }

  async deleteSubject(subjectName: string, teacherId?: string): Promise<{ deleted: boolean }> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureSubjectsTable();

    const cleanName = this.normalizeSubjectName(subjectName);
    if (cleanName.length < 2) {
      throw new BadRequestException('La asignatura debe tener al menos 2 caracteres.');
    }

    const subject = await this.subjectRepository.findOne({ where: { name: cleanName, isActive: true } });
    if (!subject) {
      throw new NotFoundException('Asignatura no encontrada.');
    }

    const teachers = await this.teacherRepository.find({ where: { isActive: true } });
    for (const teacher of teachers) {
      const currentSubjects = this.parseSubjects(teacher.subjectsJson);
      const nextSubjects = currentSubjects.filter(
        (item) => this.normalizeSubjectName(item).toLowerCase() !== cleanName.toLowerCase(),
      );
      if (nextSubjects.length !== currentSubjects.length) {
        teacher.subjectsJson = JSON.stringify(
          nextSubjects.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })),
        );
        await this.teacherRepository.save(teacher);
      }
    }

    subject.isActive = false;
    await this.subjectRepository.save(subject);
    return { deleted: true };
  }

  async createTeacher(dto: CreateTeacherA3Dto, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureTeacherRoleEnumSupportsIaIe();
    await this.ensureManagementTeacher(teacherId);
    await this.ensureSubjectsTable();
    const subjects = this.uniqueTextList((dto.asignaturas ?? []).map((item) => this.normalizeSubjectName(item)));
    await this.assertSubjectsExist(subjects);

    const teacher = this.teacherRepository.create({
      id: randomUUID(),
      fullName: dto.nombre,
      username: dto.user,
      password: dto.pass,
      role: dto.rol === 'ia_ie' ? 'admin' : (dto.rol ?? 'profesor'),
      subjectsJson: JSON.stringify(subjects),
      assignedGradesJson: JSON.stringify(dto.grados ?? []),
      isActive: true,
    });

    try {
      const saved = await this.teacherRepository.save(teacher);
      return this.mapTeacher(saved);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Ese usuario de profesor ya existe.');
      }
      throw error;
    }
  }

  async assignSubjectToTeacher(id: string, subject: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureSubjectsTable();
    const teacher = await this.teacherRepository.findOne({ where: { id, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const cleanSubject = this.normalizeSubjectName(subject);
    if (cleanSubject.length < 2) {
      throw new BadRequestException('La asignatura debe tener al menos 2 caracteres.');
    }
    await this.assertSubjectsExist([cleanSubject]);

    const currentSubjects = this.parseSubjects(teacher.subjectsJson);
    const alreadyAssigned = currentSubjects.some(
      (item) => item.trim().toLowerCase() === cleanSubject.toLowerCase(),
    );

    if (!alreadyAssigned) {
      currentSubjects.push(cleanSubject);
      teacher.subjectsJson = JSON.stringify(
        currentSubjects.sort((a, b) =>
          a.localeCompare(b, 'es', {
            sensitivity: 'base',
          }),
        ),
      );
      await this.teacherRepository.save(teacher);
    }

    return this.mapTeacher(teacher);
  }

  async assignGradeToTeacher(id: string, grade: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    const teacher = await this.teacherRepository.findOne({ where: { id, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const cleanGrade = this.normalizeGradeLabel(grade);
    if (cleanGrade.length < 1) {
      throw new BadRequestException('El grado no puede estar vacío.');
    }

    const currentGrades = this.parseGrades(teacher.assignedGradesJson);
    const alreadyAssigned = currentGrades.some(
      (item) => item.trim().toLowerCase() === cleanGrade.toLowerCase(),
    );

    if (!alreadyAssigned) {
      currentGrades.push(cleanGrade);
      teacher.assignedGradesJson = JSON.stringify(
        currentGrades.sort((a, b) =>
          a.localeCompare(b, 'es', { sensitivity: 'base' }),
        ),
      );
      await this.teacherRepository.save(teacher);
    }

    return this.mapTeacher(teacher);
  }

  async removeGradeFromTeacher(id: string, grade: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    const teacher = await this.teacherRepository.findOne({ where: { id, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const cleanGrade = this.normalizeGradeLabel(grade);
    if (cleanGrade.length < 1) {
      throw new BadRequestException('El grado no puede estar vacío.');
    }

    const currentGrades = this.parseGrades(teacher.assignedGradesJson);
    const nextGrades = currentGrades.filter(
      (item) => item.trim().toLowerCase() !== cleanGrade.toLowerCase(),
    );

    if (nextGrades.length === currentGrades.length) {
      throw new BadRequestException('El usuario no tiene asignado ese grado.');
    }

    teacher.assignedGradesJson = JSON.stringify(
      nextGrades.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })),
    );
    await this.teacherRepository.save(teacher);

    return this.mapTeacher(teacher);
  }

  async removeSubjectFromTeacher(id: string, subject: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    const teacher = await this.teacherRepository.findOne({ where: { id, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const cleanSubject = this.normalizeSubjectName(subject);
    if (cleanSubject.length < 2) {
      throw new BadRequestException('La asignatura debe tener al menos 2 caracteres.');
    }

    const currentSubjects = this.parseSubjects(teacher.subjectsJson);
    const nextSubjects = currentSubjects.filter(
      (item) => item.trim().toLowerCase() !== cleanSubject.toLowerCase(),
    );

    if (nextSubjects.length === currentSubjects.length) {
      throw new BadRequestException('El usuario no tiene asignada esa asignatura.');
    }

    teacher.subjectsJson = JSON.stringify(
      nextSubjects.sort((a, b) =>
        a.localeCompare(b, 'es', {
          sensitivity: 'base',
        }),
      ),
    );
    await this.teacherRepository.save(teacher);

    return this.mapTeacher(teacher);
  }

  async deleteTeacher(id: string, teacherId?: string): Promise<{ deleted: boolean }> {
    await this.ensureManagementTeacher(teacherId);
    const teacher = await this.teacherRepository.findOne({ where: { id, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado.');
    }
    if (teacher.role === 'admin') {
      throw new BadRequestException('No se puede eliminar un administrador.');
    }

    teacher.isActive = false;
    await this.teacherRepository.save(teacher);
    return { deleted: true };
  }

  async listStudents(grado?: string, curso?: string, teacherId?: string): Promise<Record<string, unknown>[]> {
    const allowedGrades = await this.getAllowedGradesForTeacher(teacherId);
    const students = await this.studentRepository.find({
      where: { isActive: true },
      order: { fullName: 'ASC' },
    });

    return students
      .filter((student) => {
        const matchesGrade = !grado || student.grade === grado;
        const matchesCourse = !curso || student.course === curso;
        const matchesTeacher = allowedGrades === null || allowedGrades.includes(student.grade);
        return matchesGrade && matchesCourse && matchesTeacher;
      })
      .map((student) => this.mapStudent(student));
  }

  async createStudent(dto: CreateStudentA3Dto, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureManagementTeacher(teacherId);
    const generatedId = await this.generateStudentId();

    const student = this.studentRepository.create({
      id: generatedId,
      fullName: dto.nombre,
      grade: dto.grado,
      course: dto.curso,
      email: dto.email ?? null,
      qrStableCode: `QR-${generatedId}`,
      isActive: true,
    });

    try {
      const saved = await this.studentRepository.save(student);
      return this.mapStudent(saved);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Ya existe un estudiante con ese ID o QR.');
      }
      throw error;
    }
  }

  async deleteStudent(id: string, teacherId?: string): Promise<{ deleted: boolean }> {
    await this.ensureManagementTeacher(teacherId);
    const student = await this.studentRepository.findOne({ where: { id, isActive: true } });
    if (!student) {
      throw new NotFoundException('Estudiante no encontrado.');
    }

    student.isActive = false;
    await this.studentRepository.save(student);
    return { deleted: true };
  }

  async listBulkImportLogs(teacherId?: string, limit = 50): Promise<Record<string, unknown>[]> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const logs = await this.bulkImportRepository.find({
      order: { createdAt: 'DESC' },
      take,
    });
    return logs.map((item) => this.mapBulkImportLog(item));
  }

  async getBulkImportLog(id: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    const log = await this.bulkImportRepository.findOne({ where: { id } });
    if (!log) {
      throw new NotFoundException('Registro de importación no encontrado.');
    }
    return this.mapBulkImportLog(log);
  }

  async updateBulkImportLog(id: string, notes: string, teacherId?: string): Promise<Record<string, unknown>> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    const log = await this.bulkImportRepository.findOne({ where: { id } });
    if (!log) {
      throw new NotFoundException('Registro de importación no encontrado.');
    }
    log.notes = String(notes ?? '').trim().slice(0, 500) || null;
    const saved = await this.bulkImportRepository.save(log);
    return this.mapBulkImportLog(saved);
  }

  async deleteBulkImportLog(id: string, teacherId?: string): Promise<{ deleted: boolean }> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    const exists = await this.bulkImportRepository.findOne({ where: { id } });
    if (!exists) {
      throw new NotFoundException('Registro de importación no encontrado.');
    }
    await this.bulkImportRepository.delete({ id });
    return { deleted: true };
  }

  async exportStudentsCsv(teacherId?: string): Promise<{ filename: string; csv: string; total: number; logId: string }> {
    const requester = await this.ensureAuthenticatedTeacher(teacherId);
    const allowedGrades = this.getEffectiveRole(requester) !== 'profesor'
      ? null
      : this.parseGrades(requester.assignedGradesJson).map((grade) => this.normalizeGradeLabel(grade));
    await this.ensureBulkImportLogTable();
    const allStudents = await this.studentRepository.find({
      order: { fullName: 'ASC' },
    });

    const students = allStudents.filter((student) =>
      allowedGrades === null || allowedGrades.includes(this.normalizeGradeLabel(student.grade)),
    );

    const rows = [
      ['id', 'nombre', 'grado', 'curso', 'email', 'qrStableCode', 'activo'],
      ...students.map((student) => [
        student.id,
        student.fullName,
        student.grade,
        student.course,
        student.email ?? '',
        student.qrStableCode,
        student.isActive ? '1' : '0',
      ]),
    ];

    const payload = {
      filename: `estudiantes_asistencia3_${this.getExportStamp()}.csv`,
      csv: this.buildCsv(rows),
      total: students.length,
    };

    const log = await this.createBulkImportLog({
      entityType: 'students',
      operation: 'export',
      filename: payload.filename,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      totalCount: students.length,
      status: 'success',
      errors: [],
      performedByTeacherId: requester.id,
    });

    return {
      ...payload,
      logId: log.id,
    };
  }

  async exportTeachersCsv(teacherId?: string): Promise<{ filename: string; csv: string; total: number; logId: string }> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    const teachers = await this.teacherRepository.find({
      order: { fullName: 'ASC' },
    });

    const rows = [
      ['id', 'nombre', 'usuario', 'contraseña', 'rol', 'asignaturas', 'grados', 'activo'],
      ...teachers.map((teacher) => [
        teacher.id,
        teacher.fullName,
        teacher.username,
        teacher.password,
        this.getEffectiveRole(teacher),
        this.parseSubjects(teacher.subjectsJson).join('; '),
        this.parseGrades(teacher.assignedGradesJson).join('; '),
        teacher.isActive ? '1' : '0',
      ]),
    ];

    const payload = {
      filename: `profesores_asistencia3_${this.getExportStamp()}.csv`,
      csv: this.buildCsv(rows),
      total: teachers.length,
    };

    const log = await this.createBulkImportLog({
      entityType: 'teachers',
      operation: 'export',
      filename: payload.filename,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      totalCount: teachers.length,
      status: 'success',
      errors: [],
      performedByTeacherId: teacherId ?? null,
    });

    return {
      ...payload,
      logId: log.id,
    };
  }

  async importStudentsCsv(
    csvText: string,
    teacherId?: string,
  ): Promise<{ created: number; updated: number; skipped: number; total: number; errors: string[]; logId: string }> {
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    const rows = this.parseCsvTable(csvText);
    if (rows.length < 2) {
      throw new BadRequestException('El archivo CSV de estudiantes no contiene datos.');
    }

    const headers = rows[0].map((header) => this.normalizeCsvHeader(header));
    this.assertCsvHeaders(headers, ['nombre', 'grado', 'curso', 'email']);
    this.assertCsvAllowedHeaders(headers, ['nombre', 'grado', 'curso', 'email', 'correo']);
    const seenKeys = new Set<string>();
    const errors: string[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (let index = 1; index < rows.length; index += 1) {
      const row = rows[index];
      if (this.isEmptyCsvRow(row)) {
        continue;
      }

      const data = this.csvRowToObject(headers, row);
      const name = this.normalizeHumanText(this.getCsvField(data, 'nombre'));
      const grade = this.normalizeGradeLabel(this.getCsvField(data, 'grado', 'grade'));
      const course = this.normalizeHumanText(this.getCsvField(data, 'curso', 'course')).toUpperCase();
      const email = this.normalizeHumanText(this.getCsvField(data, 'email', 'correo'));
      const rowKey = `${name}|${grade}|${course}`.toLowerCase();

      if (seenKeys.has(rowKey)) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: registro duplicado dentro del archivo.`);
        continue;
      }
      seenKeys.add(rowKey);

      if (!name || !grade || !course) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: faltan nombre, grado o curso.`);
        continue;
      }

      if (email && !this.isValidEmail(email)) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: email inválido.`);
        continue;
      }

      let student: Student | null = await this.studentRepository.findOne({
        where: { fullName: name, grade, course },
      });

      const isNew = !student;
      if (!student) {
        const id = await this.generateStudentId();
        student = this.studentRepository.create({
          id,
          fullName: name,
          grade,
          course,
          email: email || null,
          qrStableCode: `QR-${id}`,
          isActive: true,
        });
      } else {
        student.fullName = name;
        student.grade = grade;
        student.course = course;
        student.email = email || null;
        student.qrStableCode = student.qrStableCode || `QR-${student.id}`;
        student.isActive = true;
      }

      try {
        await this.studentRepository.save(student);
        if (isNew) {
          created += 1;
        } else {
          updated += 1;
        }
      } catch (error) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: ${this.describeBulkError(error)}`);
      }
    }

    const result = {
      created,
      updated,
      skipped,
      total: rows.length - 1,
      errors,
    };

    const log = await this.createBulkImportLog({
      entityType: 'students',
      operation: 'import',
      filename: null,
      createdCount: result.created,
      updatedCount: result.updated,
      skippedCount: result.skipped,
      totalCount: result.total,
      status: this.getBulkStatus(result.skipped, result.errors.length),
      errors: result.errors,
      performedByTeacherId: teacherId ?? null,
    });

    return {
      ...result,
      logId: log.id,
    };
  }

  async importTeachersCsv(
    csvText: string,
    teacherId?: string,
  ): Promise<{ created: number; updated: number; skipped: number; total: number; errors: string[]; logId: string }> {
    await this.ensureTeacherRoleEnumSupportsIaIe();
    await this.ensureAdminTeacher(teacherId);
    await this.ensureBulkImportLogTable();
    await this.ensureSubjectsTable();
    const rows = this.parseCsvTable(csvText);
    if (rows.length < 2) {
      throw new BadRequestException('El archivo CSV de profesores no contiene datos.');
    }

    const headers = rows[0].map((header) => this.normalizeCsvHeader(header));
    this.assertCsvHeaders(headers, ['nombre', 'usuario']);
    const seenKeys = new Set<string>();
    const errors: string[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (let index = 1; index < rows.length; index += 1) {
      const row = rows[index];
      if (this.isEmptyCsvRow(row)) {
        continue;
      }

      const data = this.csvRowToObject(headers, row);
      const rawId = this.getCsvField(data, 'id', 'teacherid', 'profesorid').trim();
      const username = this.getCsvField(data, 'usuario', 'user', 'username').trim();
      const name = this.getCsvField(data, 'nombre', 'fullName', 'fullname', 'name', 'profesor').trim();
      const password = this.getCsvField(data, 'contraseña', 'contrasena', 'password', 'pass').trim();
      const roleRaw = this.getCsvField(data, 'rol', 'role').trim().toLowerCase();
      const role = this.parseTeacherRole(roleRaw);
      const subjects = this.uniqueTextList(
        this.splitCsvList(this.getCsvField(data, 'asignaturas', 'subjects')).map((item) => this.normalizeSubjectName(item)),
      );
      const grades = this.uniqueTextList(
        this.splitCsvList(this.getCsvField(data, 'grados', 'grades')).map((grade) => this.normalizeGradeLabel(grade)),
      );
      const active = this.parseBooleanCsvValue(this.getCsvField(data, 'activo', 'active'), true);
      const rowKey = (rawId || username || `${name}|${role}`).toLowerCase();

      if (seenKeys.has(rowKey)) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: registro duplicado dentro del archivo.`);
        continue;
      }
      seenKeys.add(rowKey);

      if (!name || !username) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: faltan nombre o usuario.`);
        continue;
      }

      if (!role) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: rol inválido. Usa admin o profesor.`);
        continue;
      }

      try {
        await this.assertSubjectsExist(subjects);
      } catch (error) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: ${this.describeBulkError(error)}`);
        continue;
      }

      let teacher = null as Teacher | null;
      if (rawId) {
        teacher = await this.teacherRepository.findOne({ where: { id: rawId } });
      }
      if (!teacher) {
        teacher = await this.teacherRepository.findOne({ where: { username } });
      }

      const isNew = !teacher;
      if (!teacher) {
        if (!password) {
          skipped += 1;
          errors.push(`Fila ${index + 1}: los profesores nuevos requieren contraseña.`);
          continue;
        }

        teacher = this.teacherRepository.create({
          id: rawId || randomUUID(),
          fullName: name,
          username,
          password,
          role,
          subjectsJson: JSON.stringify(subjects),
          assignedGradesJson: JSON.stringify(grades),
          isActive: active,
        });
      } else {
        if (teacher.id === teacherId && !active) {
          skipped += 1;
          errors.push(`Fila ${index + 1}: no puedes desactivar tu propio usuario administrador.`);
          continue;
        }

        if (this.getEffectiveRole(teacher) === 'admin' && !active) {
          const activeAdmins = await this.countActiveAdmins();
          if (activeAdmins <= 1) {
            skipped += 1;
            errors.push(`Fila ${index + 1}: no se puede desactivar el último administrador activo.`);
            continue;
          }
        }

        teacher.fullName = name;
        teacher.username = username;
        teacher.password = password || teacher.password;
        teacher.role = role;
        teacher.subjectsJson = JSON.stringify(subjects);
        teacher.assignedGradesJson = JSON.stringify(grades);
        teacher.isActive = active;
      }

      try {
        await this.teacherRepository.save(teacher);
        if (isNew) {
          created += 1;
        } else {
          updated += 1;
        }
      } catch (error) {
        skipped += 1;
        errors.push(`Fila ${index + 1}: ${this.describeBulkError(error)}`);
      }
    }

    const result = {
      created,
      updated,
      skipped,
      total: rows.length - 1,
      errors,
    };

    const log = await this.createBulkImportLog({
      entityType: 'teachers',
      operation: 'import',
      filename: null,
      createdCount: result.created,
      updatedCount: result.updated,
      skippedCount: result.skipped,
      totalCount: result.total,
      status: this.getBulkStatus(result.skipped, result.errors.length),
      errors: result.errors,
      performedByTeacherId: teacherId ?? null,
    });

    return {
      ...result,
      logId: log.id,
    };
  }

  async markAttendance(dto: MarkAttendanceA3Dto): Promise<Record<string, unknown>> {
    const studentId = String(dto.studentId ?? '').trim();
    const qrStableCode = String(dto.qrStableCode ?? '').trim();
    const teacherId = String(dto.teacherId ?? '').trim() || undefined;
    const subject = this.normalizeSubjectName(dto.subject);

    if (subject.length < 2) {
      throw new BadRequestException('La asignatura es obligatoria para registrar asistencia.');
    }

    if (!studentId && !qrStableCode) {
      throw new BadRequestException('Debes enviar studentId o qrStableCode para registrar asistencia.');
    }

    let student = studentId
      ? await this.studentRepository.findOne({ where: { id: studentId, isActive: true } })
      : null;

    if (!student && qrStableCode) {
      student = await this.studentRepository.findOne({ where: { qrStableCode, isActive: true } });
    }

    if (!student) {
      throw new NotFoundException('Estudiante no encontrado.');
    }

    let teacher: Teacher | null = null;
    if (teacherId) {
      teacher = await this.teacherRepository.findOne({
        where: { id: teacherId, isActive: true },
      });
      if (!teacher) {
        throw new NotFoundException('Profesor no encontrado.');
      }

      if (this.getEffectiveRole(teacher) === 'profesor') {
        const allowedGrades = this.parseGrades(teacher.assignedGradesJson).map((grade) => this.normalizeGradeLabel(grade));
        const allowedSubjects = this.parseSubjects(teacher.subjectsJson).map((item) => this.normalizeSubjectName(item).toLowerCase());
        const studentGrade = this.normalizeGradeLabel(student.grade);

        if (allowedGrades.length === 0 || !allowedGrades.includes(studentGrade)) {
          throw new BadRequestException('No puedes registrar asistencia para un estudiante fuera de tus grados asignados.');
        }

        if (allowedSubjects.length === 0 || !allowedSubjects.includes(subject.toLowerCase())) {
          throw new BadRequestException('No puedes registrar asistencia para una asignatura que no tienes asignada.');
        }
      }
    }

    const date = this.toDateOnly(dto.date);
    const markedAt = new Date();

    const existingQuery = this.recordRepository
      .createQueryBuilder('record')
      .where('record.subject = :subject', { subject })
      .andWhere('record.attendanceDate = :attendanceDate', { attendanceDate: date })
      .andWhere('record.studentId = :studentId', { studentId: student.id });

    if (teacherId) {
      existingQuery.andWhere('record.teacherId = :teacherId', { teacherId });
    } else {
      existingQuery.andWhere('record.teacherId IS NULL');
    }

    const existing = await existingQuery.getOne();

    const source = dto.source ?? 'manual';
    if (existing && source === 'scan') {
      throw new ConflictException('Asistencia ya registrada para este estudiante en esta sesión.');
    }

    const record = existing
      ? Object.assign(existing, {
          status: dto.status,
          source: dto.source ?? existing.source,
          teacherId: teacherId ?? existing.teacherId ?? null,
          notes: dto.notes ?? existing.notes ?? null,
          markedAt,
        })
      : this.recordRepository.create({
          id: randomUUID(),
          subject,
          attendanceDate: date,
          studentId: student.id,
          teacherId: teacherId ?? null,
          status: dto.status,
          source: dto.source ?? 'manual',
          notes: dto.notes ?? null,
          markedAt,
        });

    try {
      const saved = await this.recordRepository.save(record);
      return this.mapRecord(saved, student);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Asistencia ya registrada para este estudiante en esta sesión.');
      }
      throw error;
    }
  }

  async dayAttendance(subject: string, dateIso: string, grado?: string, curso?: string, teacherId?: string): Promise<Record<string, unknown>> {
    const normalizedSubject = this.normalizeSubjectName(subject);
    const requester = teacherId ? await this.ensureAuthenticatedTeacher(teacherId) : null;
    const requesterRole = requester ? this.getEffectiveRole(requester) : null;
    const requesterTeacher = requesterRole === 'profesor' && requester ? requester : null;
    const allowedGrades = requesterTeacher
      ? this.parseGrades(requesterTeacher.assignedGradesJson).map((grade) => this.normalizeGradeLabel(grade))
      : null;
    const scopedTeacherId = requesterTeacher ? requesterTeacher.id : null;

    if (requesterTeacher) {
      const allowedSubjects = this.parseSubjects(requesterTeacher.subjectsJson)
        .map((item) => this.normalizeSubjectName(item).toLowerCase());
      if (allowedSubjects.length === 0 || !allowedSubjects.includes(normalizedSubject.toLowerCase())) {
        throw new BadRequestException('No puedes consultar asistencia de una asignatura que no tienes asignada.');
      }
    }

    const date = this.toDateOnly(dateIso);
    const students = await this.studentRepository.find({
      where: { isActive: true },
      order: { fullName: 'ASC' },
    });

    const filtered = students.filter(
      (student) =>
        (!grado || student.grade === grado)
        && (!curso || student.course === curso)
        && (allowedGrades === null || allowedGrades.includes(this.normalizeGradeLabel(student.grade))),
    );

    const records = await this.recordRepository.find({
      where: {
        subject: normalizedSubject,
        attendanceDate: date,
        ...(scopedTeacherId ? { teacherId: scopedTeacherId } : {}),
      },
      order: { markedAt: 'ASC' },
    });

    const byStudent = new Map<string, AsistenciaRecord>();
    records.forEach((record) => byStudent.set(record.studentId, record));

    const list = filtered.map((student) => {
      const record = byStudent.get(student.id);
      return {
        studentId: student.id,
        nombre: student.fullName,
        grado: student.grade,
        curso: student.course,
        estado: record?.status ?? 'Ausente',
        hora: record ? record.markedAt.toISOString() : null,
      };
    });

    const presentes = list.filter((item) => item.estado === 'Presente').length;
    const tardanzas = list.filter((item) => item.estado === 'Tardanza').length;
    const ausentes = list.length - presentes - tardanzas;

    return {
      subject: normalizedSubject,
      date,
      total: list.length,
      presentes,
      tardanzas,
      ausentes,
      registros: list,
    };
  }

  async weekAttendance(subject: string, startDateIso: string, endDateIso: string, teacherId?: string): Promise<Record<string, unknown>> {
    const normalizedSubject = this.normalizeSubjectName(subject);
    const requester = teacherId ? await this.ensureAuthenticatedTeacher(teacherId) : null;
    const requesterRole = requester ? this.getEffectiveRole(requester) : null;
    const requesterTeacher = requesterRole === 'profesor' && requester ? requester : null;
    const allowedGrades = requesterTeacher
      ? this.parseGrades(requesterTeacher.assignedGradesJson).map((grade) => this.normalizeGradeLabel(grade))
      : null;

    if (requesterTeacher) {
      const allowedSubjects = this.parseSubjects(requesterTeacher.subjectsJson)
        .map((item) => this.normalizeSubjectName(item).toLowerCase());
      if (allowedSubjects.length === 0 || !allowedSubjects.includes(normalizedSubject.toLowerCase())) {
        throw new BadRequestException('No puedes consultar asistencia de una asignatura que no tienes asignada.');
      }
    }

    const startDate = this.toDateOnly(startDateIso);
    const endDate = this.toDateOnly(endDateIso);

    if (startDate > endDate) {
      throw new BadRequestException('La fecha inicial no puede ser mayor a la final.');
    }

    const students = await this.studentRepository.find({
      where: { isActive: true },
      order: { fullName: 'ASC' },
    });

    const filteredStudents = allowedGrades === null
      ? students
      : students.filter((student) => allowedGrades.includes(this.normalizeGradeLabel(student.grade)));

    const recordsQuery = this.recordRepository
      .createQueryBuilder('record')
      .where('record.subject = :subject', { subject: normalizedSubject })
      .andWhere('record.attendanceDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });

    if (requesterTeacher) {
      recordsQuery.andWhere('record.teacherId = :teacherId', { teacherId: requesterTeacher.id });
    }

    const records = await recordsQuery.getMany();

    const days = this.buildDateRange(startDate, endDate);

    const report = filteredStudents.map((student) => {
      const studentRecords = records.filter((record) => record.studentId === student.id);
      const presentes = studentRecords.filter((record) => record.status === 'Presente').length;
      const tardanzas = studentRecords.filter((record) => record.status === 'Tardanza').length;
      const ausentes = Math.max(days.length - presentes - tardanzas, 0);
      const percentage = days.length > 0 ? Math.round((presentes / days.length) * 100) : 0;

      return {
        studentId: student.id,
        nombre: student.fullName,
        grado: student.grade,
        curso: student.course,
        presentes,
        tardanzas,
        ausentes,
        porcentaje: percentage,
      };
    });

    return {
      subject: normalizedSubject,
      startDate,
      endDate,
      days: days.length,
      resumen: report,
    };
  }

  private async ensureDefaultTeachers(): Promise<void> {
    await this.ensureTeacherRoleEnumSupportsIaIe();

    const defaults: Array<Partial<Teacher> & Pick<Teacher, 'fullName' | 'username' | 'password' | 'role'>> = [
      {
        fullName: 'Admin Sistema',
        username: 'admin',
        password: 'admin123',
        role: 'admin',
      },
      {
        fullName: 'IA IE',
        username: 'iaie',
        password: 'iaie2026',
        role: 'admin',
      },
      {
        fullName: 'María García',
        username: 'prof.garcia',
        password: 'garcia123',
        role: 'profesor',
      },
      {
        fullName: 'Carlos Herrera',
        username: 'prof.herrera',
        password: 'herrera123',
        role: 'profesor',
      },
      {
        fullName: 'Laura Pérez',
        username: 'prof.perez',
        password: 'perez123',
        role: 'profesor',
      },
    ];

    for (const seed of defaults) {
      const existing = await this.teacherRepository.findOne({ where: { username: seed.username } });
      if (existing) {
        continue;
      }

      const teacher = this.teacherRepository.create({
        id: randomUUID(),
        fullName: seed.fullName,
        username: seed.username,
        password: seed.password,
        role: seed.role,
        subjectsJson: JSON.stringify(seed.role === 'admin' || seed.role === 'ia_ie' ? [] : this.getSeedSubjects(seed.username)),
        assignedGradesJson: JSON.stringify(seed.role === 'admin' || seed.role === 'ia_ie' ? [] : this.getSeedGrades(seed.username)),
        isActive: true,
      });

      await this.teacherRepository.save(teacher);
    }
  }

  private getSeedSubjects(username: string): string[] {
    if (username === 'prof.garcia') return ['Matemáticas', 'Física'];
    if (username === 'prof.herrera') return ['Historia', 'Ciencias Sociales'];
    if (username === 'prof.perez') return ['Español', 'Literatura'];
    return [];
  }

  private getSeedGrades(username: string): string[] {
    if (username === 'prof.garcia') return ['8°', '9°'];
    if (username === 'prof.herrera') return ['10°', '11°'];
    if (username === 'prof.perez') return ['6°', '7°'];
    return [];
  }

  private mapTeacher(teacher: Teacher, attendanceResumen: Record<string, unknown>[] = []): Record<string, unknown> {
    return {
      id: teacher.id,
      nombre: teacher.fullName,
      user: teacher.username,
      rol: this.getEffectiveRole(teacher),
      asignaturas: this.parseSubjects(teacher.subjectsJson),
      grados: this.parseGrades(teacher.assignedGradesJson),
      asistenciaResumen: attendanceResumen,
    };
  }

  private buildAttendanceSummary(teacher: Teacher, records: AsistenciaRecord[]): Record<string, unknown>[] {
    const subjects = this.parseSubjects(teacher.subjectsJson);
    if (subjects.length === 0) {
      return [];
    }

    return subjects.map((subject) => {
      const subjectRecords = records.filter((record) => record.subject === subject);
      const lastRecord = subjectRecords[0];
      return {
        asignatura: subject,
        ultimaFecha: lastRecord?.attendanceDate ?? null,
        ultimaMarcacion: lastRecord?.markedAt ? lastRecord.markedAt.toISOString() : null,
        totalRegistros: subjectRecords.length,
      };
    });
  }

  private mapStudent(student: Student): Record<string, unknown> {
    const qrData = JSON.stringify({
      studentId: student.id,
      qrStableCode: student.qrStableCode,
    });

    return {
      id: student.id,
      nombre: student.fullName,
      grado: student.grade,
      curso: student.course,
      email: student.email ?? null,
      qrStableCode: student.qrStableCode,
      qrData,
    };
  }

  private mapRecord(record: AsistenciaRecord, student: Student): Record<string, unknown> {
    return {
      id: record.id,
      studentId: record.studentId,
      nombre: student.fullName,
      grado: student.grade,
      curso: student.course,
      subject: record.subject,
      date: record.attendanceDate,
      status: record.status,
      source: record.source,
      teacherId: record.teacherId ?? null,
      markedAt: record.markedAt,
      notes: record.notes ?? null,
    };
  }

  private parseSubjects(raw: string): string[] {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string');
      }
      return [];
    } catch {
      return [];
    }
  }

  private parseGrades(raw?: string | null): string[] {
    try {
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item): item is string => typeof item === 'string')
          .map((item) => this.normalizeGradeLabel(item))
          .filter((item) => item.length > 0);
      }
      return [];
    } catch {
      return [];
    }
  }

  private async getAllowedGradesForTeacher(teacherId?: string): Promise<string[] | null> {
    if (!teacherId) {
      return null;
    }

    const teacher = await this.teacherRepository.findOne({ where: { id: teacherId, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado.');
    }

    if (this.getEffectiveRole(teacher) !== 'profesor') {
      return null;
    }

    return this.parseGrades(teacher.assignedGradesJson).map((grade) => this.normalizeGradeLabel(grade));
  }

  private async ensureAdminTeacher(teacherId?: string): Promise<void> {
    if (!teacherId) {
      throw new BadRequestException('Se requiere un usuario autenticado para esta acción.');
    }

    const teacher = await this.teacherRepository.findOne({ where: { id: teacherId, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado.');
    }

    if (this.getEffectiveRole(teacher) !== 'admin') {
      throw new BadRequestException('Solo el administrador puede realizar esta acción.');
    }
  }

  private async ensureTeacherRoleEnumSupportsIaIe(): Promise<void> {
    const columns = await this.dataSource.query(`
      SELECT COLUMN_TYPE AS columnType
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_teachers'
        AND COLUMN_NAME = 'role'
      LIMIT 1
    `);

    const columnType = String(columns?.[0]?.columnType ?? '').toLowerCase();
    if (columnType.includes("'ia_ie'")) {
      return;
    }

    await this.dataSource.query(`
      ALTER TABLE ` + '`a3_teachers`' + `
      MODIFY ` + '`role`' + ` enum('admin', 'ia_ie', 'profesor') NOT NULL
    `);
  }

  private async ensureManagementTeacher(teacherId?: string): Promise<void> {
    if (!teacherId) {
      throw new BadRequestException('Se requiere un usuario autenticado para esta acción.');
    }

    const teacher = await this.teacherRepository.findOne({ where: { id: teacherId, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado.');
    }

    const effectiveRole = this.getEffectiveRole(teacher);
    if (effectiveRole !== 'admin' && effectiveRole !== 'ia_ie') {
      throw new BadRequestException('Solo un usuario con privilegios de gestión puede realizar esta acción.');
    }
  }

  private getEffectiveRole(teacher: Teacher): 'admin' | 'ia_ie' | 'profesor' {
    const username = String(teacher.username ?? '').trim().toLowerCase();
    const fullName = String(teacher.fullName ?? '').trim().toLowerCase();
    if (username === 'iaie' || fullName === 'ia ie') {
      return 'ia_ie';
    }
    return teacher.role;
  }

  private async ensureAuthenticatedTeacher(teacherId?: string): Promise<Teacher> {
    if (!teacherId) {
      throw new BadRequestException('Se requiere un usuario autenticado para esta acción.');
    }

    const teacher = await this.teacherRepository.findOne({ where: { id: teacherId, isActive: true } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado.');
    }

    return teacher;
  }

  private async generateStudentId(): Promise<string> {
    const students = await this.studentRepository.find({
      select: ['id'],
      withDeleted: false,
    });

    const usedNumbers = students
      .map((student) => {
        const match = /^EST-(\d+)$/.exec(student.id);
        return match ? Number(match[1]) : 0;
      })
      .filter((n) => Number.isFinite(n) && n > 0);

    let next = (usedNumbers.length > 0 ? Math.max(...usedNumbers) : 0) + 1;
    let candidate = `EST-${String(next).padStart(4, '0')}`;

    while (await this.studentRepository.exists({ where: { id: candidate } })) {
      next += 1;
      candidate = `EST-${String(next).padStart(4, '0')}`;
    }

    return candidate;
  }

  private toDateOnly(dateIso: string): string {
    const date = new Date(dateIso);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('Fecha inválida.');
    }
    return date.toISOString().split('T')[0];
  }

  private normalizeGradeLabel(value: string): string {
    const match = /^(\d{1,2})/.exec(String(value).trim());
    if (!match) {
      return String(value).trim().replace(/\s+/g, ' ');
    }
    return `${match[1]}°`;
  }

  private normalizeSubjectName(value: string): string {
    return String(value ?? '').trim().replace(/\s+/g, ' ');
  }

  private buildDateRange(startDate: string, endDate: string): string[] {
    const dates: string[] = [];
    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T00:00:00.000Z`);

    for (let cursor = start; cursor <= end; cursor = new Date(cursor.getTime() + 86400000)) {
      dates.push(cursor.toISOString().split('T')[0]);
    }

    return dates;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const code = (error as QueryFailedError & { code?: string | number }).code;
    return code === '23505' || code === 'ER_DUP_ENTRY' || code === 1062;
  }

  private getExportStamp(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private buildCsv(rows: Array<Array<unknown>>): string {
    return rows
      .map((row) => row.map((value) => this.escapeCsvValue(value)).join(','))
      .join('\n');
  }

  private escapeCsvValue(value: unknown): string {
    const text = value === null || value === undefined ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  }

  private parseCsvTable(csvText: string): string[][] {
    const rows: string[][] = [];
    const text = String(csvText || '').replace(/^\uFEFF/, '');
    let currentRow: string[] = [];
    let currentValue = '';
    let insideQuotes = false;

    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      const nextChar = text[index + 1];

      if (char === '"') {
        if (insideQuotes && nextChar === '"') {
          currentValue += '"';
          index += 1;
        } else {
          insideQuotes = !insideQuotes;
        }
        continue;
      }

      if (char === ',' && !insideQuotes) {
        currentRow.push(currentValue);
        currentValue = '';
        continue;
      }

      if ((char === '\n' || char === '\r') && !insideQuotes) {
        if (char === '\r' && nextChar === '\n') {
          index += 1;
        }
        currentRow.push(currentValue);
        if (currentRow.some((item) => item.trim().length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentValue = '';
        continue;
      }

      currentValue += char;
    }

    if (currentValue.length > 0 || currentRow.length > 0) {
      currentRow.push(currentValue);
      if (currentRow.some((item) => item.trim().length > 0)) {
        rows.push(currentRow);
      }
    }

    return rows;
  }

  private csvRowToObject(headers: string[], row: string[]): Record<string, string> {
    const data: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (!header) {
        return;
      }
      data[header] = (row[index] ?? '').trim();
    });
    return data;
  }

  private getCsvField(data: Record<string, string>, ...keys: string[]): string {
    for (const key of keys) {
      const normalized = this.normalizeCsvHeader(key);
      if (data[normalized] !== undefined) {
        return data[normalized];
      }
    }
    return '';
  }

  private normalizeCsvHeader(value: string): string {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  }

  private normalizeHumanText(value: string): string {
    return String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  }

  private assertCsvAllowedHeaders(headers: string[], allowed: string[]): void {
    const allowedSet = new Set(allowed.map((item) => this.normalizeCsvHeader(item)));
    const extras = headers.filter((header) => header && !allowedSet.has(header));
    if (extras.length > 0) {
      throw new BadRequestException(
        `CSV inválido: para estudiantes solo se permiten columnas nombre, grado, curso y email. Columnas no permitidas: ${extras.join(', ')}.`,
      );
    }
  }

  private assertCsvHeaders(headers: string[], required: string[]): void {
    const missing = required.filter((key) => !headers.includes(this.normalizeCsvHeader(key)));
    if (missing.length > 0) {
      throw new BadRequestException(`CSV inválido: faltan columnas requeridas (${missing.join(', ')}).`);
    }
  }

  private splitCsvList(value: string): string[] {
    return String(value ?? '')
      .split(/[;|]/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }

  private uniqueTextList(list: string[]): string[] {
    const dedup = new Map<string, string>();
    list.forEach((item) => {
      const clean = String(item ?? '').trim();
      if (!clean) {
        return;
      }
      const key = clean.toLowerCase();
      if (!dedup.has(key)) {
        dedup.set(key, clean);
      }
    });
    return Array.from(dedup.values());
  }

  private parseTeacherRole(value: string): 'admin' | 'ia_ie' | 'profesor' | null {
    const role = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!role || role === 'profesor') {
      return 'profesor';
    }
    if (role === 'admin') {
      return 'admin';
    }
    if (role === 'ia_ie' || role === 'iaie') {
      return 'admin';
    }
    return null;
  }

  private async countActiveAdmins(): Promise<number> {
    const admins = await this.teacherRepository.find({ where: { isActive: true, role: 'admin' } });
    return admins.filter((teacher) => this.getEffectiveRole(teacher) === 'admin').length;
  }

  private async ensureBulkImportLogTable(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS a3_bulk_import_logs (
        id varchar(36) NOT NULL,
        entityType enum('students','teachers') NOT NULL,
        operation enum('import','export') NOT NULL,
        filename varchar(255) DEFAULT NULL,
        createdCount int NOT NULL DEFAULT 0,
        updatedCount int NOT NULL DEFAULT 0,
        skippedCount int NOT NULL DEFAULT 0,
        totalCount int NOT NULL DEFAULT 0,
        status enum('success','partial','error') NOT NULL DEFAULT 'success',
        errorsJson text DEFAULT NULL,
        performedByTeacherId varchar(36) DEFAULT NULL,
        notes varchar(500) DEFAULT NULL,
        createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_a3_bulk_import_logs_created_at (createdAt)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  private async ensureSubjectsTable(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS a3_subjects (
        id varchar(36) NOT NULL,
        name varchar(120) NOT NULL,
        isActive tinyint(1) NOT NULL DEFAULT 1,
        createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_a3_subjects_name (name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  private getDefaultInstitutionalPeriods(baseYear = new Date().getUTCFullYear()): InstitutionalPeriod[] {
    return [
      { key: 'p1', label: 'Periodo 1', startDate: `${baseYear}-01-01`, endDate: `${baseYear}-03-31` },
      { key: 'p2', label: 'Periodo 2', startDate: `${baseYear}-04-01`, endDate: `${baseYear}-06-30` },
      { key: 'p3', label: 'Periodo 3', startDate: `${baseYear}-07-01`, endDate: `${baseYear}-09-30` },
      { key: 'p4', label: 'Periodo 4', startDate: `${baseYear}-10-01`, endDate: `${baseYear}-12-31` },
    ];
  }

  private normalizeInstitutionalPeriods(input: unknown): InstitutionalPeriod[] {
    const defaults = this.getDefaultInstitutionalPeriods();
    const byKey = new Map<InstitutionalPeriodKey, InstitutionalPeriod>(
      defaults.map((item) => [item.key, item]),
    );

    if (!Array.isArray(input)) {
      return defaults;
    }

    for (const raw of input) {
      if (!raw || typeof raw !== 'object') {
        continue;
      }
      const keyRaw = String((raw as { key?: string }).key ?? '').trim().toLowerCase();
      if (!(['p1', 'p2', 'p3', 'p4'] as string[]).includes(keyRaw)) {
        continue;
      }
      const key = keyRaw as InstitutionalPeriodKey;
      const current = byKey.get(key);
      if (!current) {
        continue;
      }
      const label = String((raw as { label?: string }).label ?? '').trim();
      const startDate = this.normalizeDateText((raw as { startDate?: string }).startDate);
      const endDate = this.normalizeDateText((raw as { endDate?: string }).endDate);
      byKey.set(key, {
        key,
        label: label || current.label,
        startDate: startDate || current.startDate,
        endDate: endDate || current.endDate,
      });
    }

    return defaults.map((item) => byKey.get(item.key) ?? item);
  }

  private validateInstitutionalPeriods(input: unknown): InstitutionalPeriod[] {
    const normalized = this.normalizeInstitutionalPeriods(input);
    for (const period of normalized) {
      if (!period.label || period.label.length < 3) {
        throw new BadRequestException(`El nombre de ${period.key.toUpperCase()} debe tener al menos 3 caracteres.`);
      }
      if (!period.startDate || !period.endDate) {
        throw new BadRequestException(`Debes configurar fecha inicial y final para ${period.key.toUpperCase()}.`);
      }
      if (period.startDate > period.endDate) {
        throw new BadRequestException(`La fecha inicial de ${period.key.toUpperCase()} no puede ser mayor que la final.`);
      }
    }
    return normalized;
  }

  private normalizeDateText(value?: string | null): string {
    const raw = String(value ?? '').trim();
    if (!raw) {
      return '';
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      return '';
    }
    return parsed.toISOString().split('T')[0];
  }

  private async getInstitutionalPeriods(): Promise<InstitutionalPeriod[]> {
    await this.ensurePeriodConfigTable();
    const rows = await this.dataSource.query(
      `SELECT periodsJson FROM a3_period_config WHERE id = 'default' LIMIT 1`,
    );
    if (!rows?.[0]?.periodsJson) {
      const defaults = this.getDefaultInstitutionalPeriods();
      await this.dataSource.query(
        `
          INSERT INTO a3_period_config (id, periodsJson, updatedByTeacherId)
          VALUES ('default', ?, NULL)
          ON DUPLICATE KEY UPDATE
            periodsJson = VALUES(periodsJson),
            updatedAt = CURRENT_TIMESTAMP
        `,
        [JSON.stringify(defaults)],
      );
      return defaults;
    }
    try {
      return this.normalizeInstitutionalPeriods(JSON.parse(String(rows[0].periodsJson)));
    } catch {
      return this.getDefaultInstitutionalPeriods();
    }
  }

  private async ensurePeriodConfigTable(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS a3_period_config (
        id varchar(30) NOT NULL,
        periodsJson text NOT NULL,
        updatedByTeacherId varchar(36) DEFAULT NULL,
        createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  private async assertSubjectsExist(subjects: string[]): Promise<void> {
    if (!subjects || subjects.length === 0) {
      return;
    }

    const normalized = this.uniqueTextList(subjects.map((item) => this.normalizeSubjectName(item)));
    const stored = await this.subjectRepository.find({ where: { isActive: true } });
    const registered = new Set(stored.map((item) => item.name.toLowerCase()));
    const missing = normalized.filter((item) => !registered.has(item.toLowerCase()));
    if (missing.length > 0) {
      throw new BadRequestException(`Asignaturas no registradas: ${missing.join(', ')}.`);
    }
  }

  private async syncSubjectCatalogFromTeachers(): Promise<void> {
    const teachers = await this.teacherRepository.find({ where: { isActive: true } });
    const discovered = this.uniqueTextList(
      teachers.flatMap((teacher) => this.parseSubjects(teacher.subjectsJson)).map((item) => this.normalizeSubjectName(item)),
    );

    for (const subject of discovered) {
      await this.dataSource.query(
        `
          INSERT INTO a3_subjects (id, name, isActive)
          VALUES (?, ?, 1)
          ON DUPLICATE KEY UPDATE
            isActive = VALUES(isActive),
            updatedAt = CURRENT_TIMESTAMP
        `,
        [randomUUID(), subject],
      );
    }
  }

  private async createBulkImportLog(payload: {
    entityType: 'students' | 'teachers';
    operation: 'import' | 'export';
    filename: string | null;
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    totalCount: number;
    status: 'success' | 'partial' | 'error';
    errors: string[];
    performedByTeacherId: string | null;
    notes?: string | null;
  }): Promise<BulkImportLog> {
    const log = this.bulkImportRepository.create({
      id: randomUUID(),
      entityType: payload.entityType,
      operation: payload.operation,
      filename: payload.filename,
      createdCount: payload.createdCount,
      updatedCount: payload.updatedCount,
      skippedCount: payload.skippedCount,
      totalCount: payload.totalCount,
      status: payload.status,
      errorsJson: JSON.stringify(payload.errors ?? []),
      performedByTeacherId: payload.performedByTeacherId,
      notes: payload.notes ?? null,
    });
    return this.bulkImportRepository.save(log);
  }

  private getBulkStatus(skipped: number, errorsCount: number): 'success' | 'partial' | 'error' {
    if (errorsCount > 0 && skipped > 0) {
      return 'partial';
    }
    if (errorsCount > 0 && skipped === 0) {
      return 'error';
    }
    return 'success';
  }

  private mapBulkImportLog(log: BulkImportLog): Record<string, unknown> {
    let errors: string[] = [];
    try {
      const parsed = JSON.parse(log.errorsJson ?? '[]') as unknown;
      if (Array.isArray(parsed)) {
        errors = parsed.filter((item): item is string => typeof item === 'string');
      }
    } catch {
      errors = [];
    }

    return {
      id: log.id,
      entityType: log.entityType,
      operation: log.operation,
      filename: log.filename,
      created: log.createdCount,
      updated: log.updatedCount,
      skipped: log.skippedCount,
      total: log.totalCount,
      status: log.status,
      errors,
      performedByTeacherId: log.performedByTeacherId,
      notes: log.notes,
      createdAt: log.createdAt,
      updatedAt: log.updatedAt,
    };
  }

  private parseBooleanCsvValue(value: string, defaultValue: boolean): boolean {
    const normalized = String(value ?? '').trim().toLowerCase();
    if (!normalized) {
      return defaultValue;
    }
    if (['1', 'true', 'si', 'sí', 'yes', 'y', 'activo', 'active'].includes(normalized)) {
      return true;
    }
    if (['0', 'false', 'no', 'inactive', 'inactivo', 'desactivo', 'desactivado'].includes(normalized)) {
      return false;
    }
    return defaultValue;
  }

  private isEmptyCsvRow(row: string[]): boolean {
    return row.every((item) => String(item ?? '').trim().length === 0);
  }

  private isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  private describeBulkError(error: unknown): string {
    if (error instanceof BadRequestException) {
      const response = error.getResponse();
      if (typeof response === 'string') {
        return response;
      }
      if (response && typeof response === 'object' && 'message' in response) {
        const message = (response as { message?: string | string[] }).message;
        return Array.isArray(message) ? message.join(', ') : String(message ?? 'Error de validación.');
      }
      return 'Error de validación.';
    }

    if (this.isUniqueConstraintError(error)) {
      return 'Ya existe un registro con un dato único repetido.';
    }

    return 'No se pudo procesar el registro.';
  }
}
