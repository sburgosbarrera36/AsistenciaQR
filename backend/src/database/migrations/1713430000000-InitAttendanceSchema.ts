import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitAttendanceSchema1713430000000 implements MigrationInterface {
  name = 'InitAttendanceSchema1713430000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
        CREATE TABLE \`users\` (
          \`id\` varchar(36) NOT NULL,
          \`firstName\` varchar(120) NOT NULL,
          \`lastName\` varchar(120) NOT NULL,
          \`email\` varchar(255) NOT NULL,
          \`qrStableCode\` varchar(100) NOT NULL,
          \`isActive\` tinyint(1) NOT NULL DEFAULT 1,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`)
        )
      `,
    );

    await queryRunner.query(
      `CREATE UNIQUE INDEX \`uq_users_email\` ON \`users\` (\`email\`)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX \`uq_users_qr_stable_code\` ON \`users\` (\`qrStableCode\`)`,
    );

    await queryRunner.query(
      `
        CREATE TABLE \`events\` (
          \`id\` varchar(36) NOT NULL,
          \`title\` varchar(160) NOT NULL,
          \`description\` text,
          \`startsAt\` datetime NOT NULL,
          \`endsAt\` datetime NOT NULL,
          \`publicCode\` varchar(40) NOT NULL,
          \`isActive\` tinyint(1) NOT NULL DEFAULT 1,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          CONSTRAINT \`chk_events_ends_after_starts\` CHECK (\`endsAt\` > \`startsAt\`)
        )
      `,
    );

    await queryRunner.query(
      `CREATE UNIQUE INDEX \`uq_events_public_code\` ON \`events\` (\`publicCode\`)`,
    );
    await queryRunner.query(
      `CREATE INDEX \`idx_events_time_window\` ON \`events\` (\`startsAt\`, \`endsAt\`)`,
    );

    await queryRunner.query(
      `
        CREATE TABLE \`attendance_records\` (
          \`id\` varchar(36) NOT NULL,
          \`eventId\` varchar(36) NOT NULL,
          \`userId\` varchar(36) NOT NULL,
          \`scannedByUserId\` varchar(36),
          \`source\` enum('STUDENT_SCAN', 'ADMIN_SCAN') NOT NULL,
          \`deviceFingerprint\` varchar(120),
          \`ipAddress\` varchar(45),
          \`scannedAt\` datetime NOT NULL,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          CONSTRAINT \`FK_attendance_event\` FOREIGN KEY (\`eventId\`) REFERENCES \`events\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`FK_attendance_user\` FOREIGN KEY (\`userId\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`FK_attendance_scanned_by\` FOREIGN KEY (\`scannedByUserId\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
        )
      `,
    );

    await queryRunner.query(
      `CREATE UNIQUE INDEX \`uq_attendance_event_user\` ON \`attendance_records\` (\`eventId\`, \`userId\`)`,
    );
    await queryRunner.query(
      `CREATE INDEX \`idx_attendance_event_scanned_at\` ON \`attendance_records\` (\`eventId\`, \`scannedAt\`)`,
    );
    await queryRunner.query(
      `CREATE INDEX \`idx_attendance_user_scanned_at\` ON \`attendance_records\` (\`userId\`, \`scannedAt\`)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`attendance_records\``);
    await queryRunner.query(`DROP TABLE \`events\``);
    await queryRunner.query(`DROP TABLE \`users\``);
  }
}
