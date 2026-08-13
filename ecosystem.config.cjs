/**
 * pm2 process definition for the demo deployment.
 *
 *   demo.aoi-webstudio.com  →  nginx (TLS)  →  127.0.0.1:3200  →  this process
 *
 * Matches the shape of the sibling aoi-webstudio apps already on this host
 * (core-aoi, info-aoi, mailer): the Next binary is invoked directly rather than
 * through npm, so pm2 signals reach the server instead of an npm wrapper that
 * would swallow them and leave orphaned children on restart.
 *
 * No secrets live here. AUTH_SECRET and DATABASE_URL come from
 * .env.production.local, which Next loads automatically under NODE_ENV=production
 * and which is gitignored.
 *
 * Usage:
 *   npm run build && pm2 start ecosystem.config.cjs && pm2 save
 */
module.exports = {
  apps: [
    {
      name: "fyagri-demo",
      cwd: "/home/sunhawk/Development/fyagri-system",
      script: "node_modules/next/dist/bin/next",
      // Bound to loopback on purpose: nginx is the only thing that should be
      // able to reach this port. Without -H, Next listens on 0.0.0.0 and the
      // app is reachable directly on :3200, bypassing the TLS termination and
      // security headers configured in the vhost.
      args: "start -H 127.0.0.1 -p 3200",
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      max_memory_restart: "600M",
      // A crash loop should back off rather than hammer Postgres.
      restart_delay: 2000,
      env: {
        NODE_ENV: "production",
        PORT: "3200",
      },
      time: true,
    },
  ],
};
