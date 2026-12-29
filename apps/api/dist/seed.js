import 'dotenv/config';
import { pool } from './db.js';
try {
    await pool.query(`insert into odds_config(id) values(true) on conflict do nothing`);
    console.log('Seed complete. No sample clubs or fixtures were added.');
}
finally {
    await pool.end();
}
