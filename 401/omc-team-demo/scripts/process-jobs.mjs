const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const cronSecret = process.env.INTERNAL_CRON_SECRET ?? "";
const url = new URL("/api/internal/jobs/process", appUrl);

if (!cronSecret) {
  console.error("INTERNAL_CRON_SECRET must be set before running jobs:process");
  process.exit(1);
}

const response = await fetch(url, {
  method: "POST",
  headers: {
    "x-internal-cron-secret": cronSecret,
  },
});

const body = await response.text();
console.log(body);

if (!response.ok) {
  process.exit(1);
}
