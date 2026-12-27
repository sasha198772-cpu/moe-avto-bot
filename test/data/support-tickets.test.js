import test from "node:test";
import assert from "node:assert/strict";
import {
  listOpenTicketsForUser,
  listOpenSupportTickets,
  createSupportTicket,
  getOpenTicketForUser,
  getSupportHistory,
  closeSupportTicketForUser,
  addUserMessageToSupportTicket,
  getSupportTicketForAdminReply,
  addAdminMessageToSupportTicket,
  closeSupportTicketByAdmin
} from "../../src/data/support-tickets.js";

test("user and admin ticket lists use their intended scopes and ordering", async () => {
  const calls = [];
  const db = { prepare(sql) { const call={sql}; calls.push(call); return { bind(...values) { call.values=values; return { async all(){return {results:[]};} }; }, async all(){return {results:[]};} }; } };
  assert.deepEqual(await listOpenTicketsForUser(db, "u1"), []);
  assert.deepEqual(await listOpenSupportTickets(db), []);
  assert.deepEqual(calls[0].values, ["u1"]);
  assert.match(calls[0].sql, /user_telegram_id = \? AND status = 'open'/);
  assert.match(calls[1].sql, /status = 'open'.*LIMIT 25/);
});

test("createSupportTicket persists ticket, initial message and update timestamp in order", async () => {
  const calls = [];
  const db = { prepare(sql) { const call={sql}; calls.push(call); return { bind(...values) { call.values=values; return { async run(){return calls.length===1?{meta:{last_row_id:51}}:{success:true};} }; } }; } };
  assert.equal(await createSupportTicket(db, "u1", "Sasha", "sasha", "Help"), 51);
  assert.equal(calls.length, 3);
  assert.match(calls[0].sql, /INSERT INTO support_tickets/);
  assert.deepEqual(calls[0].values, ["u1", "Sasha", "sasha"]);
  assert.match(calls[1].sql, /sender_type, message_text.*'user'/);
  assert.deepEqual(calls[1].values, [51, "Help"]);
  assert.match(calls[2].sql, /updated_at = CURRENT_TIMESTAMP/);
  assert.deepEqual(calls[2].values, [51]);
});

test("createSupportTicket returns null if D1 does not provide a valid ID", async () => {
  let calls=0;
  const db={prepare:()=>({bind:()=>({async run(){calls++;return {meta:{}};}})})};
  assert.equal(await createSupportTicket(db,"u1",null,null,"Help"),null);
  assert.equal(calls,1);
});

test("open ticket lookup and close for user are owner-scoped", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {id:4};},async run(){return {success:true};}};}};}};
  assert.deepEqual(await getOpenTicketForUser(db,4,"u1"),{id:4});
  await closeSupportTicketForUser(db,4,"u1");
  assert.deepEqual(calls.map(c=>c.values),[[4,"u1"],[4,"u1"]]);
  assert.match(calls[0].sql,/user_telegram_id = \? AND status = 'open'/);
  assert.match(calls[1].sql,/user_telegram_id = \?/);
});

test("support history only accepts the two established limits", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async all(){return {results:[{message_text:"x"}]};}};}};}};
  assert.deepEqual(await getSupportHistory(db,4,8),[{message_text:"x"}]);
  assert.deepEqual(captured.values,[4,8]);
  assert.match(captured.sql,/ORDER BY id DESC LIMIT \?/);
  await assert.rejects(getSupportHistory(db,4,100),RangeError);
});

test("user follow-up checks ownership and open status before writing", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {id:4};},async run(){return {success:true};}};}};}};
  assert.deepEqual(await addUserMessageToSupportTicket(db,4,"u1","Follow up"),{id:4});
  assert.equal(calls.length,3);
  assert.deepEqual(calls[0].values,[4,"u1"]);
  assert.deepEqual(calls[1].values,[4,"Follow up"]);
  assert.deepEqual(calls[2].values,[4]);
});

test("admin ticket lookup and reply preserve admin-side semantics", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {user_telegram_id:"u1",status:"open"};},async run(){return {success:true};}};}};}};
  assert.deepEqual(await getSupportTicketForAdminReply(db,4),{user_telegram_id:"u1",status:"open"});
  await addAdminMessageToSupportTicket(db,4,"Reply");
  await closeSupportTicketByAdmin(db,4);
  assert.equal(calls.length,4);
  assert.deepEqual(calls.map(c=>c.values),[[4],[4,"Reply"],[4],[4]]);
  assert.match(calls[1].sql,/sender_type, message_text.*'admin'/);
  assert.match(calls[3].sql,/SET status = 'closed'/);
});
