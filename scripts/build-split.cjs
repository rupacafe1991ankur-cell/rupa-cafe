// Build isolated upload directories. Never copy the repository or local credentials.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const root = path.resolve(__dirname, "..");
const [target, origin] = process.argv.slice(2);
if (!["backend", "frontend"].includes(target)) throw Error("Choose backend or frontend");
if (target === "frontend" && !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin)) {
  throw Error("Supply the verified production backend origin");
}
const out = fs.mkdtempSync(path.join(os.tmpdir(), "rupa-" + target + "-"));
function copy(src, dest, extensions) {
  fs.cpSync(path.join(root, src), path.join(out, dest), {
    recursive: true,
    filter(file) {
      if (fs.lstatSync(file).isSymbolicLink() || path.basename(file).startsWith(".")) return false;
      return fs.statSync(file).isDirectory() || extensions.includes(path.extname(file));
    }
  });
}
function write(name, data) {
  fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 2) + "\n");
}
if (target === "backend") {
  for (const dir of ["backend", "database/config", "database/preview", "database/index.js", "api/index.js"]) {
    copy(dir, dir, [".js", ".json"]);
  }
  const { name, version, dependencies, overrides } = require("../package.json");
  write("package.json", { name: name + "-backend", version, private: true, dependencies, overrides });
  const lock = require("../package-lock.json");
  lock.name = name + "-backend";
  lock.packages[""] = { name: lock.name, version, dependencies };
  for (const [key, pkg] of Object.entries(lock.packages)) if (pkg.dev) delete lock.packages[key];
  write("package-lock.json", lock);
  fs.mkdirSync(path.join(out, "public"));
  fs.writeFileSync(path.join(out, "public/robots.txt"), "User-agent: *\nDisallow: /\n");
  write("vercel.json", {
    framework: null, regions:["bom1"], installCommand: "npm ci --omit=dev", outputDirectory: "public",
    rewrites: ["/api/(.*)", "/sitemap.xml"].map(source => ({ source, destination: "/api" }))
  });
} else {
  const assets = [".js", ".html", ".css", ".ico", ".svg", ".jpg", ".jpeg", ".webp", ".png", ".mp3", ".txt", ".woff2", ".webmanifest"];
  copy("frontend/customer", "public", assets);
  copy("frontend/admin", "public/admin", assets);
  write("vercel.json", {
    framework: null, buildCommand: "", installCommand: "", outputDirectory: "public",
    headers: [{source:"/(.*)",headers:[
      {key:"X-Content-Type-Options",value:"nosniff"},
      {key:"X-Frame-Options",value:"DENY"},
      {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
      {key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=(self)"},
      {key:"Content-Security-Policy",value:"base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'"}
    ]}],
    rewrites: [
      { source: "/api/:path*", destination: origin + "/api/:path*" },
      { source: "/sitemap.xml", destination: origin + "/sitemap.xml" }
    ]
  });
}
fs.writeFileSync(path.join(out, ".vercelignore"), ".env*\nnode_modules\n.git\n");
console.log(out);
