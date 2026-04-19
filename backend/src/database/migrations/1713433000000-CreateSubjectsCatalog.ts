import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubjectsCatalog1713433000000 implements MigrationInterface {
  name = 'CreateSubjectsCatalog1713433000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
        CREATE TABLE IF NOT EXISTS \`a3_subjects\` (
          \`id\` varchar(36) NOT NULL,
          \`name\` varchar(120) NOT NULL,
          \`isActive\` tinyint(1) NOT NULL DEFAULT 1,
          \`createdAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_a3_subjects_name\` (\`name\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS \`a3_subjects\`');
  }
}
