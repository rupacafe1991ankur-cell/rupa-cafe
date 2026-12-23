module.exports = process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY
  ? require("./config/supabase")
  : null;
