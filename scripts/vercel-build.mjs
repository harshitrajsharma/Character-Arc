import { execSync } from "node:child_process";

const run = (command) => {
  execSync(command, { stdio: "inherit" });
};

const environment = process.env.VERCEL_ENV;

if (!environment) {
  throw new Error("VERCEL_ENV is missing.");
}

console.log("Deployment environment:", environment);

if (environment === "production") {
  if (!process.env.DIRECT_URL) {
    throw new Error("Production DIRECT_URL is missing.");
  }

  console.log("Applying production database migrations...");
  run("npm run db:migrate:deploy");
} else {
  console.log("Skipping production database migrations.");
}

console.log("Building Character Arc...");
run("npm run build");