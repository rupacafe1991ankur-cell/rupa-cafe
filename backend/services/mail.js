const nodemailer = require("nodemailer");

const fallbackHost = "smtp-relay.sendinblue.com";
const smtpHost = "smtp-relay.brevo.com";
let mailTransport;
async function sendCafeMail(recipient, subject, html, text) {
  const {BREVO_SMTP_LOGIN, BREVO_SMTP_KEY, SENDER_EMAIL} = process.env;
  if (!BREVO_SMTP_LOGIN || !BREVO_SMTP_KEY || !SENDER_EMAIL) {
    throw Object.assign(new Error("SMTP settings missing"), {code:"ECONFIG"});
  }
  const options = {
    host: smtpHost,
    dnsTimeout: 4000,
    port: 465,
    secure: true,
    auth: {user: BREVO_SMTP_LOGIN, pass: BREVO_SMTP_KEY},
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true
  };
  mailTransport ??= nodemailer.createTransport(options);
  const message = {
    from: {name:"Rupa Cafe", address:SENDER_EMAIL},
    to: {address:recipient},
    subject, html, text
  };
  try {
    return await mailTransport.sendMail(message);
  } catch (error) {
    // DNS fails before SMTP submission. Never replay an ambiguous send.
    if (error.code !== "EDNS") throw error;
    const retry = nodemailer.createTransport({
      ...options, host: fallbackHost, tls: {servername: fallbackHost, rejectUnauthorized: true}
    });
    return retry.sendMail(message);
  }
}

function reportMailFailure(action, error) {
  console.error(action, "Brevo SMTP unavailable", error.code || "ESMTP", error.responseCode || "");
}

module.exports = { sendCafeMail, reportMailFailure };
