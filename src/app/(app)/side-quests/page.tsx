import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Badge, ConfigurationNotice, EmptyState, Field, PageHeader, Panel, SignedOutState } from "@/components/ui";
import { getAiPreferences, getSideQuests } from "@/lib/ai/context";
import { isAiConfigured } from "@/lib/ai/client";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import type { Tables } from "@/types/database";
import { acceptSideQuest, completeSideQuest, declineSideQuest, suggestSideQuests } from "./actions";

export const metadata: Metadata = { title: "Side quests · LEVI Leveling" };

const DIFFICULTY_TONE: Record<string, string> = { easy: "completed", medium: "active", hard: "blocked" };

function SideQuestCard({ quest, today }: { quest: Tables<"side_quests">; today: string }) {
  const open = (quest.status === "offered" || quest.status === "accepted") && quest.expires_on >= today;
  return (
    <article className="item side-quest">
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <span className="item-title">{quest.title}</span>
        <Badge tone={DIFFICULTY_TONE[quest.difficulty]}>{quest.difficulty} · +{quest.xp_reward} XP</Badge>
        <Badge>{quest.category}</Badge>
        {quest.estimate_minutes ? <span className="faint">~{quest.estimate_minutes} min</span> : null}
        {quest.status !== "offered" ? <Badge tone={quest.status === "completed" ? "completed" : undefined}>{quest.status}</Badge> : null}
      </div>
      <p>{quest.description}</p>
      {quest.reason ? <p className="faint">Why: {quest.reason}</p> : null}
      {quest.linked_quest_id ? <p className="faint"><Link href="/quests">Moves a quest forward</Link></p> : null}
      {quest.evidence ? <p className="faint">Done: {quest.evidence}</p> : null}
      {open ? (
        <div className="stack-sm">
          <ActionForm action={completeSideQuest} submitLabel={`Complete (+${quest.xp_reward} XP)`} effect="impact" hidden={{ sideQuestId: quest.id }}>
            <Field label="What did you do?" htmlFor={`evidence-${quest.id}`} hint="One or two sentences. This is your evidence.">
              <textarea id={`evidence-${quest.id}`} name="evidence" rows={2} maxLength={2000} required />
            </Field>
          </ActionForm>
          <div className="row" style={{ gap: 8 }}>
            {quest.status === "offered" ? (
              <ActionForm action={acceptSideQuest} submitLabel="Accept" submitClassName="button ghost tiny" hidden={{ sideQuestId: quest.id }}>
                {null}
              </ActionForm>
            ) : null}
            <ActionForm action={declineSideQuest} submitLabel="Not for me" submitClassName="button ghost tiny" hidden={{ sideQuestId: quest.id }}>
              {null}
            </ActionForm>
          </div>
          <p className="faint">Open until {quest.expires_on}.</p>
        </div>
      ) : null}
    </article>
  );
}

/**
 * Side quests: optional challenges the AI picks from your interests, quests, habits and
 * recent days. Rewards are fixed by difficulty in the database (30 / 60 / 120 XP), and
 * completing one needs a line of evidence, like every other XP in LEVI Leveling.
 */
export default async function SideQuestsPage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Side quests" />;
  const [quests, prefs] = await Promise.all([getSideQuests(session, 60), getAiPreferences(session)]);
  const aiReady = isAiConfigured();
  const today = session.today;
  const open = quests.filter((q) => (q.status === "offered" || q.status === "accepted") && q.expires_on >= today);
  const history = quests.filter((q) => !open.includes(q)).slice(0, 25);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader
        eyebrow="Side quests"
        title="Today's side quests"
        description="Optional challenges chosen by the AI from your interests, quests, habits and recent days. Easy 30 XP, medium 60, hard 120 — paid once, with evidence."
      />

      {!aiReady ? (
        <Panel>
          <EmptyState
            title="AI is not set up yet"
            description="Open the FreeLLMAPI app, copy its unified key (Keys → Unified API key), add FREELLMAPI_API_KEY=… to LEVI Leveling's .env.local, and restart LEVI Leveling."
          />
        </Panel>
      ) : null}

      {aiReady && (!prefs || prefs.interests.length === 0) ? (
        <Panel>
          <p>
            Tell the AI what you&apos;re into for better side quests: <Link href="/settings#ai">add your interests in Settings</Link>.
          </p>
        </Panel>
      ) : null}

      <Panel>
        <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <h2>{open.length ? `${open.length} open` : "Nothing open"}</h2>
          {aiReady ? (
            <ActionForm action={suggestSideQuests} submitLabel="Suggest side quests" pendingLabel="Asking the AI…" submitClassName="button">
              {null}
            </ActionForm>
          ) : null}
        </div>
        {open.length === 0 ? (
          <EmptyState title="No side quests right now" description={aiReady ? "Ask for some, or open Today — they arrive automatically once a day." : "Set up AI to get side quests."} />
        ) : (
          <div className="items">{open.map((quest) => <SideQuestCard key={quest.id} quest={quest} today={today} />)}</div>
        )}
      </Panel>

      {history.length ? (
        <Panel>
          <p className="eyebrow">History</p>
          <div className="items">{history.map((quest) => <SideQuestCard key={quest.id} quest={quest} today={today} />)}</div>
        </Panel>
      ) : null}
    </div>
  );
}
