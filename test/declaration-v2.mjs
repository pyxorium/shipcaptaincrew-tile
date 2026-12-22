// How a host checks a version 2 declaration (SC31), for the tests and as the model for Raku's own. Version 1
// (Contagion's) let entries it didn't know go by, so a game could state a promise its host never kept. Version 2 is
// strict: every entry is one the host knows, with a value it agrees to; anything else is refused.
//
// The record's shape is checked with Raku's general checker's rules (the parts of the lexicon language a game record uses).

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const is = (want) => (v) => JSON.stringify(v) === JSON.stringify(want);
const words = (max) => (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const filePath = (v) => typeof v === 'string' && /^\/[\w.-]+$/.test(v);

/** The only shape a version 2 declaration may have: a function checks a value, an object an object's exact entries. */
const VERSION_2 = (collection) => ({
  declaration: is(2), name: words(100), about: words(1000), statement: words(300),
  network: is('none'), identity: is('none'),
  engine: {
    path: filePath, standard: is(1), imports: is('none'),
    limits: { bytes: whole(1, 65536), memoryBytes: whole(1, 1048576), milliseconds: whole(1, 1000) },
    essentials: { daily: { call: is('std_check_daily'), args: is(['year', 'month', 'day', 'moveCount']), fields: is(['mode', 'day', 'moves']) } },
    moves: { field: is('moves'), input: is('std_input'), encoding: words(200) },
    answers: { result: words(200), reason: words(200), label: is('std_label'), line: is('std_line') },
    streak: { call: is('std_streak'), args: is(['dayCount', 'year', 'month', 'day']), input: is('std_input'), cap: is('std_days_cap'), encoding: words(300), answer: words(200) },
  },
  lexicon: { path: filePath, id: is(collection) },
  writes: { collection: is(collection), perSave: is(1), maxBytes: whole(1, 16384), hostAdds: is(['$type', 'game', 'engine', 'declaration', 'createdAt']) },
  reads: is([{ collection, whose: "the player's own", by: 'the host', why: ['the once-a-day rule', 'the streak'] }]),
  tells: { streak: is(['current', 'longest']) },
  remembers: { what: is('the games on the page'), where: is('this browser'), by: is('the host'), slot: is('one for each account, and one for signed out'), maxBytes: whole(1, 4096),
    until: { daily: is('the end of its day'), free: is('another free game takes its place') } },
  files: is('never with progress'),
  neverSaved: is(['free']),
  days: words(300),
  houseRules: { modes: { daily: { requires: is(['day']), forbids: is(['seed']) } }, daily: { atMost: is(1), per: is('day'), dayField: is('day'), timeZone: is('America/Denver'), window: is(['today', 'yesterday']) } },
});

/** null when a host can honor it, else where it goes wrong. */
export function checkDeclaration2(d, collection) {
  const look = (rule, v, at) => {
    if (typeof rule === 'function') return rule(v) ? null : at;
    if (!isObj(v)) return at;
    for (const k of Object.keys(v)) if (!Object.hasOwn(rule, k)) return `${at}${at && '.'}${k} (not known)`;
    for (const k of Object.keys(rule)) { const bad = look(rule[k], v[k], `${at}${at && '.'}${k}`); if (bad) return bad; }
    return null;
  };
  return look(VERSION_2(collection), d, '');
}

const isCid = (s) => typeof s === 'string' && /^b[a-z2-7]{20,100}$/.test(s);
/** null when a record fits the lexicon's main record exactly, else what's wrong. */
export function checkShape(lexicon, record) {
  const def = lexicon.defs.main.record, { $type, ...rest } = record;
  if ($type !== undefined && $type !== lexicon.id) return '$type';
  for (const k of def.required) if (!(k in rest)) return `${k} missing`;
  for (const [k, v] of Object.entries(rest)) {
    if (!def.properties[k]) return `unknown field ${k}`;
    const bad = value(def.properties[k], v, k);
    if (bad) return bad;
  }
  return null;
}
function value(p, v, at) {
  if (p.type === 'string') return typeof v === 'string' && v.length >= (p.minLength ?? 0) && v.length <= (p.maxLength ?? Infinity) && (!p.enum || p.enum.includes(v)) && (p.format !== 'cid' || isCid(v)) && (p.format !== 'datetime' || !Number.isNaN(Date.parse(v))) ? null : at;
  if (p.type === 'integer') return Number.isInteger(v) && v >= (p.minimum ?? -Infinity) && v <= (p.maximum ?? Infinity) ? null : at;
  if (p.type === 'array') {
    if (!Array.isArray(v) || v.length < (p.minLength ?? 0) || v.length > (p.maxLength ?? Infinity)) return at;
    return v.map((x, i) => value(p.items, x, `${at}[${i}]`)).find(Boolean) || null;
  }
  if (p.ref === 'com.atproto.repo.strongRef') return isObj(v) && Object.keys(v).length === 2 && typeof v.uri === 'string' && v.uri.startsWith('at://') && isCid(v.cid) ? null : at;
  return `${at} (a type this doesn't check)`;
}
