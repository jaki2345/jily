// Pure-logic checks that run without Electron.
const assert = require('assert');
require('child_process').execSync('npx tsc -p tsconfig.main.json', { stdio: 'inherit' });
const { parseTimeQuery } = require('../dist/shared/timeparse.js');
const { deepMerge, DEFAULT_SETTINGS } = require('../dist/shared/settings.js');
const now = new Date(2026, 11, 9, 15, 0);
let r = parseTimeQuery('What was I doing at 11:00?', now);
assert.strictEqual(new Date(r.from).getHours() * 60 + new Date(r.from).getMinutes(), 10 * 60 + 40);
r = parseTimeQuery('yesterday at 3 pm', now); assert.strictEqual(new Date(r.from + 20 * 60000).getDate(), 8); assert.strictEqual(new Date(r.from + 20 * 60000).getHours(), 15);
r = parseTimeQuery('دیروز ساعت ۱۱', now); assert.ok(r && new Date(r.from + 20 * 60000).getDate() === 8);
assert.strictEqual(parseTimeQuery('hello there', now), null);
assert.strictEqual(deepMerge(DEFAULT_SETTINGS, { jelly: { size: 99 } }).jelly.size, 99);
console.log('time + settings: OK');
const { redact } = require('../dist/shared/redact.js');
assert.ok(!/4111/.test(redact('card 4111 1111 1111 1111 ok')) && !/@/.test(redact('mail me a.b@c.io')) && /\[token\]/.test(redact('key nvapi-abcdefghijklmnop1234')));
console.log('redact: OK');
try {
  const Database = require('better-sqlite3'); const db = new Database(':memory:');
  db.exec("CREATE TABLE u(id INTEGER PRIMARY KEY, ts INTEGER, summary TEXT)"); db.prepare('INSERT INTO u(ts,summary) VALUES(?,?)').run(1, 'x');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM u').get().c, 1); console.log('sqlite: OK');
} catch (e) { console.log('sqlite skipped (native module not built for this Node):', e.message.split('\n')[0]); }
const { RRule } = require('rrule');
const rule = new RRule({ freq: RRule.DAILY, dtstart: new Date(2026, 0, 1, 9, 0) });
assert.ok(RRule.fromString(rule.toString()).after(new Date(), false) > new Date()); console.log('rrule: OK');
