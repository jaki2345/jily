// Fails if a tracked file looks like it contains a real secret. Run: npm run scan
const { execSync } = require('child_process'); const fs = require('fs');
const RULES = [[/nvapi-[A-Za-z0-9_-]{20,}/, 'NVIDIA key'], [/AIza[0-9A-Za-z_-]{30,}/, 'Google API key'], [/\b(?:sk|ghp|gho|xox[abp])-[A-Za-z0-9_-]{20,}/, 'token'], [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key']];
let files; try { files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean); } catch { files = execSync('find . -type f -not -path "./node_modules/*" -not -path "./dist/*" -not -path "./.git/*" -not -path "./release/*"', { encoding: 'utf8' }).split('\n').filter(Boolean); }
let bad = 0;
for (const f of files) { if (/\.(png|jpg|gif|ico|woff2?|lock)$/.test(f) || f.endsWith('package-lock.json') || f.includes('scan-secrets') || f.includes('selftest') || f.includes('shared/redact')) continue; let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; } for (const [re, n] of RULES) if (re.test(t)) { console.log(`POSSIBLE ${n} in ${f}`); bad++; } }
console.log(bad ? `${bad} problem(s) found` : 'secret scan: clean'); process.exit(bad ? 1 : 0);
