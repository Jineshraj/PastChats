const target = new URL(process.env.SITE_URL || "http://localhost");
if (target.protocol!=="https:" || target.username || target.password || target.href!==target.origin+"/" ||
    ["localhost","127.0.0.1","[::1]"].includes(target.hostname))
  throw Error("Set SITE_URL to the canonical public HTTPS origin before building for Pages.");
