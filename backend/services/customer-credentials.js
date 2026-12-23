// Legacy users have a bare bcrypt hash. Only customers opting into Google
// get a versioned credential record in the existing users.password text field.
// An empty hash means there is no password login until a verified reset.
const prefix = "google:v1:";

function linkedCredentials(sub, hash = "") {
  return prefix + Buffer.from(sub, "utf8").toString("base64url") + ":" + hash;
}

function readCredentials(value) {
  if (!value?.startsWith(prefix)) return {hash:value, sub:null};
  const [id, hash] = value.slice(prefix.length).split(":");
  if (!id || hash === undefined) throw new Error("Invalid credential record");
  return {sub:Buffer.from(id, "base64url").toString("utf8"), hash};
}

function replacePassword(value, hash) {
  const {sub} = readCredentials(value);
  return sub ? linkedCredentials(sub, hash) : hash;
}

module.exports = {linkedCredentials, readCredentials, replacePassword};
