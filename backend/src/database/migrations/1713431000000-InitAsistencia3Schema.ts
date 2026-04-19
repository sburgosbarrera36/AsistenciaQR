import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitAsistencia3Schema1713431000000 implements MigrationInterface {
  name = 'InitAsistencia3Schema1713431000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
        CREATE TABLE IF NOT EXISTS \`a3_teachers\` (
          \`id\` varchar(36) NOT NULL,
          \`fullName\` varchar(160) NOT NULL,
          \`username\` varchar(80) NOT NULL,
          \`password\` varchar(120) NOT NULL,
          \`role\` enum('admin', 'profesor') NOT NULL,
          \`subjectsJson\` text NOT NULL,
          \`isActive\` tinyint(1) NOT NULL DEFAULT 1,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_a3_teachers_username\` (\`username\`)
        )
      `,
    );

    await queryRunner.query(
      `
        CREATE TABLE IF NOT EXISTS \`a3_students\` (
          \`id\` varchar(40) NOT NULL,
          \`fullName\` varchar(160) NOT NULL,
          \`grade\` varchar(10) NOT NULL,
          \`course\` varchar(10) NOT NULL,
          \`email\` varchar(255) NULL,
          \`qrStableCode\` varchar(100) NOT NULL,
          \`isActive\` tinyint(1) NOT NULL DEFAULT 1,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_a3_students_qr_stable_code\` (\`qrStableCode\`)
        )
      `,
    );

    await queryRunner.query(
      `
        CREATE TABLE IF NOT EXISTS \`a3_attendance_records\` (
          \`id\` varchar(36) NOT NULL,
          \`subject\` varchar(120) NOT NULL,
          \`attendanceDate\` date NOT NULL,
          \`studentId\` varchar(40) NOT NULL,
          \`teacherId\` varchar(36) NULL,
          \`status\` enum('Presente', 'Ausente', 'Tardanza') NOT NULL,
          \`source\` enum('scan', 'manual') NOT NULL DEFAULT 'manual',
          \`markedAt\` datetime NOT NULL,
          \`notes\` varchar(255) NULL,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_a3_attendance_subject_date_student\` (\`subject\`, \`attendanceDate\`, \`studentId\`),
          KEY \`idx_a3_attendance_subject_date\` (\`subject\`, \`attendanceDate\`),
          CONSTRAINT \`FK_a3_attendance_student\` FOREIGN KEY (\`studentId\`) REFERENCES \`a3_students\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`FK_a3_attendance_teacher\` FOREIGN KEY (\`teacherId\`) REFERENCES \`a3_teachers\`(\`id\`) ON DELETE SET NULL
        )
      `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`a3_attendance_records\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`a3_students\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`a3_teachers\``);
  }
}
