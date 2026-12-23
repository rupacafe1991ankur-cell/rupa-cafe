module.exports = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? require("./config/supabase")
  : null;
