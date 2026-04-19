const mysql = require('mysql2/promise');
(async () => {
  const conn = await mysql.createConnection({ host: 'localhost', port: 3306, user: 'root', password: '1234', database: 'asistencia_qr' });
  const [cols] = await conn.query("SHOW COLUMNS FROM `a3_teachers` LIKE 'assignedGradesJson'");
  if (cols.length === 0) {
    await conn.query("ALTER TABLE `a3_teachers` ADD `assignedGradesJson` text NULL");
    console.log('COLUMN_ADDED');
  } else {
    console.log('COLUMN_EXISTS');
  }
  await conn.query("UPDATE `a3_teachers` SET `assignedGradesJson` = COALESCE(`assignedGradesJson`, '[]')");
  const [rows] = await conn.query("SELECT id, fullName, username, role, assignedGradesJson FROM `a3_teachers`");
  console.log(JSON.stringify(rows));
  await conn.end();
})().catch(err => { console.error(err); process.exit(1); });
