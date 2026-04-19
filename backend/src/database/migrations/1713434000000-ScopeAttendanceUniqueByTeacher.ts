import { MigrationInterface, QueryRunner } from 'typeorm';

export class ScopeAttendanceUniqueByTeacher1713434000000 implements MigrationInterface {
  name = 'ScopeAttendanceUniqueByTeacher1713434000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const oldIndex = await queryRunner.query(`
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_attendance_records'
        AND INDEX_NAME = 'uq_a3_attendance_subject_date_student'
      LIMIT 1
    `) as Array<{ INDEX_NAME: string }>;

    if (oldIndex.length > 0) {
      await queryRunner.query(`
        ALTER TABLE \`a3_attendance_records\`
        DROP INDEX \`uq_a3_attendance_subject_date_student\`
      `);
    }

    const newIndex = await queryRunner.query(`
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_attendance_records'
        AND INDEX_NAME = 'uq_a3_attendance_subject_date_student_teacher'
      LIMIT 1
    `) as Array<{ INDEX_NAME: string }>;

    if (newIndex.length === 0) {
      await queryRunner.query(`
        ALTER TABLE \`a3_attendance_records\`
        ADD UNIQUE INDEX \`uq_a3_attendance_subject_date_student_teacher\`
        (\`subject\`, \`attendanceDate\`, \`studentId\`, \`teacherId\`)
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const newIndex = await queryRunner.query(`
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_attendance_records'
        AND INDEX_NAME = 'uq_a3_attendance_subject_date_student_teacher'
      LIMIT 1
    `) as Array<{ INDEX_NAME: string }>;

    if (newIndex.length > 0) {
      await queryRunner.query(`
        ALTER TABLE \`a3_attendance_records\`
        DROP INDEX \`uq_a3_attendance_subject_date_student_teacher\`
      `);
    }

    const oldIndex = await queryRunner.query(`
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_attendance_records'
        AND INDEX_NAME = 'uq_a3_attendance_subject_date_student'
      LIMIT 1
    `) as Array<{ INDEX_NAME: string }>;

    if (oldIndex.length === 0) {
      await queryRunner.query(`
        ALTER TABLE \`a3_attendance_records\`
        ADD UNIQUE INDEX \`uq_a3_attendance_subject_date_student\`
        (\`subject\`, \`attendanceDate\`, \`studentId\`)
      `);
    }
  }
}
