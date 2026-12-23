const test = require("node:test");
const assert = require("node:assert/strict");

const smtp = require("nodemailer");
const {sendCafeMail} = require("../../backend/services/mail");

test("SMTP retries only DNS failures and verifies the fallback hostname", async t => {
  Object.assign(process.env, {BREVO_SMTP_LOGIN:"qa", BREVO_SMTP_KEY:"dummy", SENDER_EMAIL:"qa@example.invalid"});
  const calls = [];
  let failure = "EDNS";

  t.mock.method(smtp, "createTransport", options => ({
    sendMail: async message => {
      calls.push({options, message});
      if (options.host !== "smtp-relay.sendinblue.com") throw Object.assign(new Error("test"), {code:failure});
      return "accepted";
    }
  }));
  const send = () => sendCafeMail("test@example.invalid", "Cancelled", "test");
  assert.equal(await send(), "accepted");
  assert.equal(calls[1].options.tls.servername, "smtp-relay.sendinblue.com");
  assert.equal(calls[1].options.secure, true);
  assert.deepEqual(calls[0].message, calls[1].message);
  failure = "ETIMEDOUT";
  await assert.rejects(send, {code:failure});
  assert.equal(calls.length, 3);
});
