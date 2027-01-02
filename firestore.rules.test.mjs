// The Punla household part of firestore.rules, on the local Firestore emulator with made-up people. Nothing touches the real database.
//   (Java 25 or newer) java -jar ~/.cache/firebase/emulators/cloud-firestore-emulator-*.jar --host 127.0.0.1 --port 8181 --rules firestore.rules
//   node firestore.rules.test.mjs
const HOST = "http://127.0.0.1:" + (process.env.PORT || 8181), DB = "projects/demo-rules/databases/(default)/documents";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), as = uid => uid === "admin" ? "owner" : `${b64({ alg: "none" })}.${b64({ sub: uid, user_id: uid, iat: 0, exp: 9999999999 })}.`;
const V = v => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(V) } } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === "object" ? { mapValue: { fields: F(v) } } : typeof v === "number" ? { integerValue: String(v) } : { stringValue: v };
const F = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, V(v)]));
const call = async (uid, path, body, method = "POST") => (await fetch(`${HOST}/v1/${path}`, { method, headers: { Authorization: "Bearer " + as(uid), "Content-Type": "application/json" }, body: body && JSON.stringify(body) })).status;
const get = (uid, p) => call(uid, `${DB}/${p}`, null, "GET");
// set: the fields given (a dot goes into a map), union/remove: arrays, drop: fields to delete
const write = (uid, p, { set = {}, union = {}, remove = {}, drop = [] } = {}, whole) => { const fields = {}; for (const [k, v] of Object.entries(set)) { const [a, b] = k.split("."); if (b) (fields[a] ||= {})[b] = v; else fields[a] = v; }
  const name = `${DB}/${p}`, t = (o, kind) => Object.entries(o).map(([fieldPath, v]) => ({ fieldPath, [kind]: { values: v.map(V) } }));
  return call(uid, `${DB}:commit`, { writes: [{ update: { name, fields: F(fields) }, ...(whole ? {} : { updateMask: { fieldPaths: [...Object.keys(set), ...drop] } }), updateTransforms: [...t(union, "appendMissingElements"), ...t(remove, "removeAllFromArray")] }] }); };
const del = (uid, p) => call(uid, `${DB}:commit`, { writes: [{ delete: `${DB}/${p}` }] });
const soon = new Date(Date.now() + 864e5), past = new Date(Date.now() - 1000); let bad = 0, n = 0;
const is = async (what, status, want) => { const got = await status; n++; if (got !== want) { bad++; console.log(`FAIL ${what}: ${got}, want ${want}`); } else console.log("ok   " + what); };
const OK = 200, NO = 403, H = "households/h1";
const start = (o = {}) => write("admin", H, { set: { owner: "ana", members: ["ana", "bea", "carl"], names: { ana: "Ana", bea: "Bea", carl: "Carl" }, invite: null, inviteExp: null, inviteN: 2, join: "old", ...o } }, true);
const join = (uid, code) => write(uid, H, { set: { ["names." + uid]: uid, join: code }, union: { members: [uid] } });
const block = (uid, who) => write(uid, H, { set: { invite: null, inviteExp: null }, union: { blocked: [who] }, remove: { members: [who] } });
const invite = (uid, code, size, exp = soon) => write(uid, H, { set: { invite: code, inviteExp: exp, inviteN: size } });

await start(); await write("admin", H + "/entries/b1", { set: { by: "bea", note: "x", amt: 1 } }, true); await write("admin", H + "/entries/a1", { set: { by: "ana", amt: 1 } }, true); await write("admin", H + "/bills/r", { set: { by: "ana", name: "Rent" } }, true);
// as it was
await is("a member reads the household, its entries and bills", Promise.all([get("bea", H), get("bea", H + "/entries/a1"), get("bea", H + "/bills/r")]).then(r => Math.max(...r)), OK);
await is("a stranger reads none of it", Promise.all([get("dan", H), get("dan", H + "/entries/a1"), get("dan", H + "/bills/r")]).then(r => Math.min(...r)), NO);
await is("no invite, no way in", join("dan", "old"), NO);
// block
await is("a member can't block another", block("bea", "carl"), NO);
await is("a member can't take another out", write("bea", H, { remove: { members: ["carl"] }, drop: ["names.carl"] }), NO);
await is("a member can't block the owner", block("bea", "ana"), NO);
await is("a live invite made before the block", invite("ana", "before", 3), OK);
await is("the owner blocks someone", block("ana", "bea"), OK);
await is("the blocked one reads none of it", Promise.all([get("bea", H), get("bea", H + "/entries/a1"), get("bea", H + "/entries/b1"), get("bea", H + "/bills/r")]).then(r => Math.min(...r)), NO);
await is("... and writes nothing", Promise.all([write("bea", H + "/entries/b2", { set: { by: "bea" } }, true), write("bea", H + "/entries/b1", { set: { by: "bea", note: "y" } }), del("bea", H + "/entries/b1"), write("bea", H + "/bills/r", { set: { name: "x" } })]).then(r => Math.min(...r)), NO);
await is("the invite from before the block is off, for the blocked one and for anyone", Promise.all([join("bea", "before"), join("dan", "before")]).then(r => Math.min(...r)), NO);
await is("the owner makes a new invite", invite("ana", "new", 2), OK);
await is("the blocked one can't use the new invite", join("bea", "new"), NO);
await is("... nor take themself off the list while joining", write("bea", H, { set: { "names.bea": "Bea", join: "new" }, union: { members: ["bea"] }, remove: { blocked: ["bea"] } }), NO);
await is("... nor just take themself off the list", write("bea", H, { remove: { blocked: ["bea"] } }), NO);
await is("a member can't unblock them", write("carl", H, { remove: { blocked: ["bea"] } }), NO);
await is("a member can't unblock them while leaving", write("carl", H, { remove: { members: ["carl"], blocked: ["bea"] }, drop: ["names.carl"] }), NO);
await is("the others still share", Promise.all([get("carl", H + "/entries/b1"), write("carl", H + "/entries/c1", { set: { by: "carl" } }, true)]).then(r => Math.max(...r)), OK);
await is("someone else can use the new invite", join("dan", "new"), OK);
// unblock
await is("the owner unblocks them", write("ana", H, { remove: { blocked: ["bea"] }, drop: ["names.bea"] }), OK);
await is("unblocked isn't back in", get("bea", H), NO);
await is("... and the used invite doesn't work", join("bea", "new"), NO);
await is("... a new one does", invite("ana", "again", 3).then(() => join("bea", "again")), OK);
// a household from before there was a block list, as the live ones are
await start({ members: ["ana"], names: { ana: "Ana" }, invite: "first", inviteExp: soon, inviteN: 1 });
await is("a household without a block list: joining works as before", join("bea", "first"), OK);
await start({ members: ["ana"], names: { ana: "Ana" }, invite: "first", inviteExp: past, inviteN: 1 });
await is("... and an old invite doesn't", join("bea", "first"), NO);
await start(); await is("a member leaves as before", write("bea", H, { remove: { members: ["bea"] }, drop: ["names.bea"] }), OK);
await is("the owner stops sharing", del("ana", H), OK);
console.log(bad ? `${bad} of ${n} failed` : `${n} passed`); process.exit(bad ? 1 : 0);
