import test from "node:test";
import assert from "node:assert/strict";
import { requestTelegramApi } from "../../src/telegram/api.js";

test("Telegram transport sends the expected Bot API URL and JSON request", async () => {
  let captured;
  const response={ok:true,status:200};
  const fakeFetch=async (url,options)=>{captured={url,options};return response;};
  const payload={chat_id:"123",text:"Hello"};
  assert.equal(await requestTelegramApi("bot-token","sendMessage",payload,fakeFetch),response);
  assert.equal(captured.url,"https://api.telegram.org/botbot-token/sendMessage");
  assert.equal(captured.options.method,"POST");
  assert.deepEqual(captured.options.headers,{"Content-Type":"application/json"});
  assert.equal(captured.options.body,JSON.stringify(payload));
});

test("Telegram transport passes the requested method through unchanged", async () => {
  let url;
  await requestTelegramApi("token","sendPhoto",{chat_id:1,photo:"file-id"},async value=>{url=value;return {};});
  assert.equal(url,"https://api.telegram.org/bottoken/sendPhoto");
});
