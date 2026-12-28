import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { HOME } from '../src/config.ts';

/**
 * Reads lgtm's own database, and can't change it: `node scripts/read-db.ts "SELECT ..."` prints one line of JSON for each row.
 * Without a question it lists the tables. Times are in ms, so `datetime(at / 1000, 'unixepoch', 'localtime')` makes one readable,
 * and `json_extract(body, '$.state.kind')` reads a field of a task. Set LGTM_HOME for the database of a demo.
 */
const db = new DatabaseSync(join(HOME, 'lgtm.db'), { readOnly: true });
const [question] = process.argv.slice(2);
if (question) for (const row of db.prepare(question).iterate()) console.log(JSON.stringify(row));
else {
  for (const { name } of db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
    const columns = db.prepare('SELECT name FROM pragma_table_info(?)').all(name!).map((column) => column.name);
    console.log(`${name}: ${columns.join(', ')}`);
  }
}
db.close();
