import { redirect } from "next/navigation";

import { Shell } from "@/components/layout/shell";
import { formatDate } from "@/lib/utils";
import { getCurrentUser } from "@/server/auth/current-user";
import { db } from "@/server/db";

export default async function IntegrationsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const accounts = await db.providerAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
  });

  return (
    <Shell title="Integrations" description="Connect your providers, trigger syncs, and monitor auth / sync health.">
      <section className="panel integration-list">
        {["STRAVA", "GARMIN"].map((provider) => {
          const account = accounts.find((item) => item.provider === provider);
          return (
            <article className="integration-card" key={provider}>
              <div>
                <h2>{provider}</h2>
                <p className="muted">
                  {account
                    ? `Connected${account.lastSyncedAt ? ` · last synced ${formatDate(account.lastSyncedAt)}` : ""}`
                    : "Not connected"}
                </p>
                {account?.lastSyncError ? <p className="error-note">{account.lastSyncError}</p> : null}
              </div>
              <div className="button-row">
                <a className="button" href={`/api/providers/${provider.toLowerCase()}/start`}>
                  {account ? `Reconnect ${provider}` : `Connect ${provider}`}
                </a>
                {account ? (
                  <form action={`/api/providers/${provider.toLowerCase()}/sync`} method="post">
                    <button className="button-secondary" type="submit">Sync now</button>
                  </form>
                ) : null}
                {account ? (
                  <form action="/api/providers/disconnect" method="post">
                    <input type="hidden" name="provider" value={provider} />
                    <button className="button-danger" type="submit">Disconnect</button>
                  </form>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>
    </Shell>
  );
}
