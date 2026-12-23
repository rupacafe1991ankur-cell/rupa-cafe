const nodemailer = require("nodemailer");

let mailTransport;
async function sendCafeMail(recipient, subject, html, text) {
  const {BREVO_SMTP_LOGIN, BREVO_SMTP_KEY, SENDER_EMAIL} = process.env;
  if (!BREVO_SMTP_LOGIN || !BREVO_SMTP_KEY || !SENDER_EMAIL) {
    throw Object.assign(new Error("SMTP settings missing"), {code:"ECONFIG"});
  }
  mailTransport ??= nodemailer.createTransport({
    host: "smtp-relay.brevo.com",
    port: 465,
    secure: true,
    auth: {user: BREVO_SMTP_LOGIN, pass: BREVO_SMTP_KEY},
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true
  });
  return mailTransport.sendMail({
    from: {name:"Rupa Cafe", address:SENDER_EMAIL},
    to: {address:recipient},
    subject, html, text
  });
}

function reportMailFailure(action, error) {
  console.error(action, "Brevo SMTP unavailable", error.code || "ESMTP", error.responseCode || "");
}

module.exports = { sendCafeMail, reportMailFailure };
