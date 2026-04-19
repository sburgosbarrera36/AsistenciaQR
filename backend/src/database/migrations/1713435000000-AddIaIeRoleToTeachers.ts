import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIaIeRoleToTeachers1713435000000 implements MigrationInterface {
  name = 'AddIaIeRoleToTeachers1713435000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ` + '`a3_teachers`' + `
      MODIFY ` + '`role`' + ` enum('admin', 'ia_ie', 'profesor') NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ` + '`a3_teachers`' + `
      MODIFY ` + '`role`' + ` enum('admin', 'profesor') NOT NULL
    `);
  }
}
