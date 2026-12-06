import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { ConfigurationNotice, EmptyState, PageHeader, Panel, SignedOutState } from "@/components/ui";
import { rupees } from "@/lib/money";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { setPaidBack, settlePerson } from "./actions";

export const metadata: Metadata = { title: "Who owes you · LEVI Leveling" };

interface Share {
  id: string;
  person: string;
  amount_minor: number;
  settled_on: string | null;
  created_at: string;
  money_entries: { note: string | null; entry_date: string; category: string } | null;
}

export default async function OwedPage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Who owes you" />;
  const { data, error } = await session.supabase
    .from("money_shares")
    .select("id, entry_id, person, amount_minor, settled_on, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load who owes you: ${error.message}`);
  const ids = [...new Set((data ?? []).map((s) => s.entry_id))];
  const { data: entries, error: entryError } = ids.length
    ? await session.supabase.from("money_entries").select("id, note, entry_date, category").in("id", ids)
    : { data: [], error: null };
  if (entryError) throw new Error(`Could not load the bills: ${entryError.message}`);
  const bills = new Map((entries ?? []).map((e) => [e.id, e]));
  const shares: Share[] = (data ?? []).map((s) => ({ ...s, money_entries: bills.get(s.entry_id) ?? null }));
  const open = shares.filter((s) => !s.settled_on);
  const paid = shares.filter((s) => s.settled_on).slice(0, 20);

  const people = new Map<string, { name: string; total: number; shares: Share[] }>();
  for (const share of open) {
    const key = share.person.toLowerCase();
    const entry = people.get(key) ?? { name: share.person, total: 0, shares: [] };
    entry.total += share.amount_minor;
    entry.shares.push(share);
    people.set(key, entry);
  }
  const total = open.reduce((sum, s) => sum + s.amount_minor, 0);
  const what = (s: Share) => `${s.money_entries?.note ?? s.money_entries?.category ?? "A bill"} · ${s.money_entries?.entry_date ?? ""}`;

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Money"
        title="Who owes you"
        description={total ? `${rupees(total)} is still owed to you.` : "Nobody owes you anything right now."}
        actions={<Link className="button" href="/home?do=split">Split a new bill</Link>}
      />

      {people.size === 0 ? (
        <Panel>
          <EmptyState title="All square" description="When you split a bill, tell Levi: “spent 600 on dinner split with Arun and Priya”. Your share goes into spending, and what the others owe shows up here." />
        </Panel>
      ) : (
        <div className="grid">
          {[...people.values()].sort((a, b) => b.total - a.total).map((p) => (
            <Panel key={p.name}>
              <div className="stack-sm">
                <div className="row-between">
                  <h2>{p.name}</h2>
                  <b className="owed-total">{rupees(p.total)}</b>
                </div>
                <ul className="owed-list">
                  {p.shares.map((s) => (
                    <li key={s.id} className="owed-row">
                      <span>
                        <b>{rupees(s.amount_minor)}</b>
                        <span className="muted"> for {what(s)}</span>
                      </span>
                      <ActionForm action={setPaidBack} hidden={{ shareId: s.id, paid: "yes" }} submitLabel="Paid back" submitClassName="button secondary tiny" pendingLabel="Saving…">{null}</ActionForm>
                    </li>
                  ))}
                </ul>
                {p.shares.length > 1 ? (
                  <ActionForm action={settlePerson} hidden={{ person: p.name }} submitLabel={`${p.name} paid it all`} submitClassName="button tiny" pendingLabel="Saving…">{null}</ActionForm>
                ) : null}
              </div>
            </Panel>
          ))}
        </div>
      )}

      {paid.length ? (
        <Panel>
          <div className="stack-sm">
            <h2>Paid back</h2>
            <ul className="owed-list">
              {paid.map((s) => (
                <li key={s.id} className="owed-row">
                  <span>
                    <b>{s.person}</b> paid {rupees(s.amount_minor)}
                    <span className="muted"> on {s.settled_on} · {what(s)}</span>
                  </span>
                  <ActionForm action={setPaidBack} hidden={{ shareId: s.id, paid: "no" }} submitLabel="Not paid yet" submitClassName="button ghost tiny" pendingLabel="Saving…">{null}</ActionForm>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
