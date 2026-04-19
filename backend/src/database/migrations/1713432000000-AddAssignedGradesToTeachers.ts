import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssignedGradesToTeachers1713432000000 implements MigrationInterface {
  name = 'AddAssignedGradesToTeachers1713432000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_teachers'
        AND COLUMN_NAME = 'assignedGradesJson'
      LIMIT 1
    `) as Array<{ COLUMN_NAME: string }>;

    if (table.length === 0) {
      await queryRunner.query(`ALTER TABLE \`a3_teachers\` ADD \`assignedGradesJson\` text NULL`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'a3_teachers'
        AND COLUMN_NAME = 'assignedGradesJson'
      LIMIT 1
    `) as Array<{ COLUMN_NAME: string }>;

    if (table.length > 0) {
      await queryRunner.query(`ALTER TABLE \`a3_teachers\` DROP COLUMN \`assignedGradesJson\``);
    }
  }
}