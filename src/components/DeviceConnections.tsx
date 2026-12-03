"use client";

import { useActionState } from "react";
import { createDeviceConnection, revokeDeviceConnection, type ConnectResult } from "@/app/(app)/settings/actions";
import { ActionForm } from "@/components/ActionForm";

export interface DeviceConnection {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
}

/** Connect LEVI Command Center: a read-only view of today, revocable at any time. */
export function DeviceConnections({ connections, timeZone }: { connections: DeviceConnection[]; timeZone: string }) {
  const [state, run, pending] = useActionState<ConnectResult | null, FormData>(createDeviceConnection, null);
  const when = (value: string) => new Date(value).toLocaleString("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="stack-sm">
      <form action={run}>
        <input type="hidden" name="label" value="Command Center" />
        <button className="button" type="submit" disabled={pending}>{pending ? "Creating…" : "Create a connect code"}</button>
      </form>
      {state?.error ? <p className="notice error" role="alert">{state.error}</p> : null}
      {state?.code ? (
        <div className="stack-sm" role="status">
          <p>Copy this into Command Center → Settings → LEVI OS today. It is shown only once.</p>
          <textarea readOnly rows={4} value={state.code} aria-label="Connect code" onFocus={(event) => event.currentTarget.select()} />
        </div>
      ) : null}
      {connections.length ? (
        <div className="items">
          {connections.map((connection) => (
            <article className="item row-between" key={connection.id}>
              <span>
                {connection.label}{" "}
                <span className="faint">
                  since {when(connection.created_at)} · {connection.last_used_at ? `last used ${when(connection.last_used_at)}` : "never used"}
                </span>
              </span>
              <ActionForm action={revokeDeviceConnection} submitLabel="Disconnect" submitClassName="button ghost tiny" hidden={{ connectionId: connection.id }}>
                {null}
              </ActionForm>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
