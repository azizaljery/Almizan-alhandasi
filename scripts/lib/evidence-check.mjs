// An acceptance item is backed only by artifacts that exist and say something. Free text, placeholders, empty files and tests that
// were not part of a passing run do not count. This checks the evidence's existence and shape; it does not judge engineering truth.
import fs from 'node:fs';
import path from 'node:path';
const PLACEHOLDER = /^(?:x+|todo|tbd|n\/a|na|none|-+|\.+|pending|ok|yes)$/i;
/** item: {id, evidence:[repo-relative paths], tests?:[test file paths]}; opts: {root, passedTests?:Set<string>} */
export function checkEvidence(item, {root = '.', passedTests = null, minBytes = 20} = {}) {
  const problems = [];
  const list = Array.isArray(item?.evidence) ? item.evidence : [];
  if (!item?.id) problems.push('NO_ID');
  if (!list.length && !(item?.tests || []).length) problems.push('NO_EVIDENCE');
  for (const entry of list) {
    if (typeof entry !== 'string' || !entry.trim() || PLACEHOLDER.test(entry.trim())) { problems.push('PLACEHOLDER:' + String(entry)); continue; }
    const file = path.resolve(root, entry);
    if (!file.startsWith(path.resolve(root) + path.sep) && file !== path.resolve(root)) { problems.push('OUTSIDE_ROOT:' + entry); continue; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { problems.push('MISSING:' + entry); continue; }
    const text = fs.readFileSync(file);
    if (text.length < minBytes) { problems.push('TOO_SMALL:' + entry); continue; }
    if (/\.json$/i.test(entry)) { try { const j = JSON.parse(text.toString('utf8')); if (j === null || (typeof j === 'object' && !Object.keys(j).length)) problems.push('EMPTY_JSON:' + entry); } catch { problems.push('INVALID_JSON:' + entry); } }
  }
  for (const t of item?.tests || []) {
    if (!fs.existsSync(path.resolve(root, t))) problems.push('TEST_MISSING:' + t);
    else if (passedTests && !passedTests.has(t)) problems.push('TEST_NOT_IN_PASSING_RUN:' + t);
  }
  return {id: item?.id ?? null, status: problems.length ? 'REJECTED' : passedTests ? 'ACCEPTED' : 'UNVERIFIED_RUN', problems};
}
