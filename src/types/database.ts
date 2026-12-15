export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type QuestKind = "main" | "subquest";
export type EvidenceType = "note" | "url" | "file" | "metric";
export type XpSource =
  | "quest_completion"
  | "daily_mission"
  | "habit"
  | "milestone"
  | "bonus"
  | "achievement";
export type MissionStatus = "planned" | "active" | "completed" | "skipped" | "blocked";
export type MissionPriority = "urgent" | "high" | "normal" | "low";
export type ProgressStatus = "not_started" | "in_progress" | "done";
export type FocusEndReason = "completed" | "discarded";
export type ActionKind =
  | "mission_created"
  | "mission_status_changed"
  | "mission_deleted"
  | "habit_created"
  | "habit_archived"
  | "habit_restored"
  | "habit_deleted"
  | "habit_logged"
  | "habit_unlogged"
  | "time_zone_changed";
export type ActionSubject = "mission" | "habit" | "profile";
export type SideQuestStatus = "offered" | "accepted" | "completed" | "declined" | "expired";
export type SideQuestDifficulty = "easy" | "medium" | "hard";
export type ListKind = "buy" | "watch" | "read";
export type ListStatus = "planned" | "active" | "done";
export type ListFormat = "film" | "series" | "video" | "book" | "article";
export type ListPriority = "high" | "normal" | "low";
export type MoneyKind = "expense" | "income";
export type PlaceKind = "faith" | "learning" | "fitness" | "nature" | "family" | "service" | "other";
export type AiRunKind = "side_quests" | "day_plan" | "week_review";

/**
 * Shapes of the objects Supabase returns. Kept hand-written (rather than generated)
 * so the queries in src/lib/queries.ts are type-checked against the migrations.
 */
export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; display_name: string | null; time_zone: string; created_at: string; updated_at: string; onboarded_at: string | null };
        Insert: { id: string; display_name?: string | null; time_zone?: string };
        Update: { display_name?: string | null; time_zone?: string };
        Relationships: [];
      };
      quests: {
        Row: {
          id: string;
          user_id: string;
          parent_quest_id: string | null;
          title: string;
          kind: QuestKind;
          due_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          parent_quest_id?: string | null;
          title: string;
          kind?: QuestKind;
          due_date?: string | null;
        };
        Update: { title?: string; due_date?: string | null };
        Relationships: [];
      };
      quest_steps: {
        Row: {
          id: string;
          quest_id: string;
          title: string;
          position: number;
          completed_at: string | null;
          evidence_type: EvidenceType | null;
          evidence_value: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          quest_id: string;
          title: string;
          position: number;
          completed_at?: string | null;
          evidence_type?: EvidenceType | null;
          evidence_value?: string | null;
        };
        Update: {
          title?: string;
          position?: number;
          completed_at?: string | null;
          evidence_type?: EvidenceType | null;
          evidence_value?: string | null;
        };
        Relationships: [];
      };
      xp_ledger: {
        Row: {
          id: string;
          user_id: string;
          source: XpSource;
          source_id: string;
          amount: number;
          note: string | null;
          awarded_at: string;
          reversal_of: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      daily_missions: {
        Row: {
          id: string;
          user_id: string;
          mission_date: string;
          title: string;
          notes: string | null;
          priority: MissionPriority;
          estimate_minutes: number | null;
          success_criteria: string | null;
          quest_id: string | null;
          status: MissionStatus;
          position: number;
          completed_at: string | null;
          outcome: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          mission_date: string;
          title: string;
          notes?: string | null;
          priority?: MissionPriority;
          estimate_minutes?: number | null;
          success_criteria?: string | null;
          quest_id?: string | null;
          status?: MissionStatus;
          position?: number;
        };
        Update: {
          title?: string;
          priority?: MissionPriority;
          estimate_minutes?: number | null;
          success_criteria?: string | null;
          notes?: string | null;
          mission_date?: string;
          position?: number;
        };
        Relationships: [];
      };
      habits: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          category: string | null;
          schedule_weekdays: number[] | null;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          name: string;
          category?: string | null;
          schedule_weekdays?: number[] | null;
          archived_at?: string | null;
        };
        Update: {
          name?: string;
          category?: string | null;
          schedule_weekdays?: number[] | null;
          archived_at?: string | null;
        };
        Relationships: [];
      };
      habit_logs: {
        Row: {
          id: string;
          habit_id: string;
          log_date: string;
          completed: boolean;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      achievements: {
        Row: { id: string; title: string; description: string; xp: number; sort_order: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      player_achievements: {
        Row: { user_id: string; achievement_id: string; unlocked_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      focus_sessions: {
        Row: {
          id: string;
          user_id: string;
          mission_id: string | null;
          intent: string;
          note: string | null;
          started_at: string;
          ended_at: string | null;
          ended_reason: FocusEndReason | null;
          created_at: string;
          updated_at: string;
        };
        /** Written only by start_focus_session() / end_focus_session(). */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      action_log: {
        Row: {
          id: number;
          user_id: string;
          occurred_at: string;
          kind: ActionKind;
          subject: ActionSubject;
          subject_id: string;
          /** Status transitions, calendar dates and zone names only — never content. */
          detail: Json;
        };
        /** Append-only: written by triggers, never by a client. */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ai_preferences: {
        Row: {
          user_id: string;
          interests: string[];
          about: string | null;
          auto_side_quests: boolean;
          daily_side_quest_count: number;
          updated_at: string;
        };
        /** Written only by set_ai_preferences(). */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      side_quests: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          description: string;
          reason: string | null;
          category: string;
          difficulty: SideQuestDifficulty;
          estimate_minutes: number | null;
          xp_reward: number;
          status: SideQuestStatus;
          offered_on: string;
          expires_on: string;
          linked_quest_id: string | null;
          evidence: string | null;
          completed_at: string | null;
          model: string | null;
          created_at: string;
          updated_at: string;
        };
        /** Written only by the side-quest functions. */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      device_connections: {
        /** token_hash exists in the table but no client may read it. */
        Row: { id: string; user_id: string; label: string; created_at: string; last_used_at: string | null; revoked_at: string | null };
        /** Written only by create_device_connection() / revoke_device_connection(). */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      list_items: {
        Row: {
          id: string;
          user_id: string;
          kind: ListKind;
          title: string;
          format: ListFormat | null;
          priority: ListPriority;
          status: ListStatus;
          note: string | null;
          url: string | null;
          price_minor: number | null;
          progress_current: number;
          progress_total: number | null;
          finished_on: string | null;
          takeaway: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          kind: ListKind;
          title: string;
          format?: ListFormat | null;
          priority?: ListPriority;
          note?: string | null;
          url?: string | null;
          price_minor?: number | null;
          progress_total?: number | null;
        };
        /** "done" is set only by finish_list_item(). */
        Update: {
          title?: string;
          format?: ListFormat | null;
          priority?: ListPriority;
          status?: "planned" | "active";
          note?: string | null;
          url?: string | null;
          price_minor?: number | null;
          progress_current?: number;
          progress_total?: number | null;
        };
        Relationships: [];
      };
      money_entries: {
        Row: {
          id: string;
          user_id: string;
          kind: MoneyKind;
          amount_minor: number;
          category: string;
          note: string | null;
          entry_date: string;
          list_item_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { kind: MoneyKind; amount_minor: number; category: string; note?: string | null; entry_date: string };
        Update: { kind?: MoneyKind; amount_minor?: number; category?: string; note?: string | null; entry_date?: string };
        Relationships: [];
      };
      money_shares: {
        Row: { id: string; user_id: string; entry_id: string; person: string; amount_minor: number; settled_on: string | null; created_at: string };
        /** Written only by split_bill(). */
        Insert: never;
        /** Only whether it was paid back. */
        Update: { settled_on?: string | null };
        Relationships: [];
      };
      check_ins: {
        Row: {
          id: string;
          user_id: string;
          kind: "sleep" | "move" | "feel" | "did" | "goal";
          entry_date: string;
          bed_minute: number | null;
          wake_minute: number | null;
          quality: number | null;
          minutes: number | null;
          activity: string | null;
          meters: number | null;
          steps: number | null;
          part: "body" | "mind" | "day" | "spend" | null;
          score: number | null;
          reasons: string[];
          note: string | null;
          mission_id: string | null;
          created_at: string;
        };
        Insert: {
          kind: "sleep" | "move" | "feel" | "did" | "goal";
          entry_date: string;
          bed_minute?: number | null;
          wake_minute?: number | null;
          quality?: number | null;
          minutes?: number | null;
          activity?: string | null;
          meters?: number | null;
          steps?: number | null;
          part?: "body" | "mind" | "day" | "spend" | null;
          score?: number | null;
          reasons?: string[];
          note?: string | null;
          mission_id?: string | null;
        };
        Update: { reasons?: string[] };
        Relationships: [];
      };
      levi_settings: {
        Row: { user_id: string; style: string; tease: number; simple_words: boolean; bed_minute: number; wake_minute: number; ai_help: boolean; taught: Record<string, string>; created_at: string };
        Insert: { user_id?: string; style?: string; tease?: number; simple_words?: boolean; bed_minute?: number; wake_minute?: number; ai_help?: boolean; taught?: Record<string, string> };
        Update: { style?: string; tease?: number; simple_words?: boolean; bed_minute?: number; wake_minute?: number; ai_help?: boolean; taught?: Record<string, string> };
        Relationships: [];
      };
      spending_categories: {
        Row: { id: string; user_id: string; name: string; icon: string; color: string; words: string[]; pinned: boolean; position: number; created_at: string };
        Insert: { name: string; icon?: string; color?: string; words?: string[]; pinned?: boolean; position?: number };
        /** The name changes only through rename_spending_category(). */
        Update: { icon?: string; color?: string; words?: string[]; pinned?: boolean; position?: number };
        Relationships: [];
      };
      money_budgets: {
        Row: { user_id: string; category: string; limit_minor: number; created_at: string; updated_at: string };
        Insert: { category: string; limit_minor: number };
        Update: { category?: string; limit_minor?: number };
        Relationships: [];
      };
      savings_goals: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          target_minor: number;
          target_date: string | null;
          reached_on: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { name: string; target_minor: number; target_date?: string | null };
        Update: { name?: string; target_minor?: number; target_date?: string | null };
        Relationships: [];
      };
      savings_deposits: {
        Row: { id: string; goal_id: string; amount_minor: number; saved_on: string; created_at: string };
        /** Written only by add_saving(). */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      places: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          kind: PlaceKind;
          goal_per_week: number | null;
          latitude: number | null;
          longitude: number | null;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { name: string; kind?: PlaceKind; goal_per_week?: number | null };
        Update: { name?: string; kind?: PlaceKind; goal_per_week?: number | null; latitude?: number | null; longitude?: number | null; archived_at?: string | null };
        Relationships: [];
      };
      place_visits: {
        Row: { id: string; place_id: string; visit_date: string; note: string | null; created_at: string };
        /** Written only by check_in() / undo_visit(). */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      journal_entries: {
        Row: {
          id: string;
          user_id: string;
          entry_date: string;
          mood: number | null;
          grateful: string | null;
          learned: string | null;
          body: string | null;
          created_at: string;
          updated_at: string;
        };
        /** Written only by save_journal() / append_journal(). */
        Insert: never;
        Update: never;
        Relationships: [];
      };
      learning_subjects: {
        Row: { id: string; user_id: string; name: string; archived_at: string | null; created_at: string; updated_at: string };
        Insert: { name: string };
        Update: { name?: string; archived_at?: string | null };
        Relationships: [];
      };
      study_logs: {
        Row: { id: string; subject_id: string; study_date: string; minutes: number; note: string | null; created_at: string };
        Insert: { subject_id: string; study_date: string; minutes: number; note?: string | null };
        Update: never;
        Relationships: [];
      };
      learning_cards: {
        Row: {
          id: string;
          subject_id: string;
          question: string;
          answer: string;
          step: number;
          due_on: string;
          last_reviewed_on: string | null;
          reviews: number;
          created_at: string;
          updated_at: string;
        };
        /** Added by add_card(); the schedule moves only through review_card(). */
        Insert: never;
        Update: { question?: string; answer?: string };
        Relationships: [];
      };
      ai_runs: {
        Row: { id: number; user_id: string; kind: AiRunKind; model: string | null; ok: boolean; detail: string | null; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      savings_progress: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          target_minor: number;
          target_date: string | null;
          reached_on: string | null;
          created_at: string;
          saved_minor: number;
        };
        Relationships: [];
      };
      quest_progress: {
        Row: {
          id: string;
          user_id: string;
          parent_quest_id: string | null;
          title: string;
          kind: QuestKind;
          due_date: string | null;
          created_at: string;
          updated_at: string;
          progress_percent: number;
          status: ProgressStatus;
        };
        Relationships: [];
      };
      player_stats: {
        Row: {
          user_id: string;
          total_xp: number;
          level: number;
          current_level_floor_xp: number;
          xp_into_level: number;
          xp_for_next_level: number;
          xp_to_next_level: number;
          quests_completed: number;
          subquests_completed: number;
          missions_completed: number;
          missions_skipped: number;
          missions_blocked: number;
          habits_logged: number;
          steps_completed: number;
        };
        Relationships: [];
      };
      level_history: {
        Row: {
          event_id: string;
          user_id: string;
          source: XpSource;
          source_id: string;
          amount: number;
          awarded_at: string;
          lifetime_xp_after: number;
          level_after: number;
        };
        Relationships: [];
      };
      focus_session_log: {
        Row: {
          id: string;
          user_id: string;
          mission_id: string | null;
          intent: string;
          note: string | null;
          started_at: string;
          ended_at: string | null;
          ended_reason: FocusEndReason | null;
          /** The caller's local calendar date the session started on. */
          started_on: string;
          elapsed_seconds: number;
          /** True only once the session has been ended and counted. */
          counted: boolean;
        };
        Relationships: [];
      };
      action_history: {
        Row: {
          id: number;
          user_id: string;
          occurred_at: string;
          /** The caller's local calendar date the event happened on (derived). */
          occurred_on: string;
          kind: ActionKind;
          subject: ActionSubject;
          subject_id: string;
          detail: Json;
          /** The subject's current name, resolved live; null if it was deleted. */
          subject_label: string | null;
        };
        Relationships: [];
      };
      xp_by_source: {
        Row: {
          user_id: string;
          source: XpSource;
          awarded: number;
          adjusted: number;
          net: number;
          entries: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      complete_quest_step: {
        Args: { p_step_id: string; p_evidence_type: EvidenceType; p_evidence_value: string };
        Returns: { step_id: string; completed_at: string; xp_awarded: boolean }[];
      };
      create_mission: {
        Args: {
          p_mission_date: string;
          p_title: string;
          p_priority?: MissionPriority;
          p_estimate_minutes?: number | null;
          p_success_criteria?: string | null;
          p_quest_id?: string | null;
          p_notes?: string | null;
        };
        Returns: string;
      };
      set_mission_status: {
        Args: { p_mission_id: string; p_status: MissionStatus; p_outcome?: string | null };
        Returns: boolean;
      };
      reopen_mission: { Args: { p_mission_id: string }; Returns: boolean };
      log_habit: {
        Args: { p_habit_id: string; p_log_date: string; p_completed: boolean; p_note?: string | null };
        Returns: { log_id: string; completed: boolean; xp_delta: number }[];
      };
      habit_summary: {
        Args: { p_today: string };
        Returns: {
          habit_id: string;
          name: string;
          category: string | null;
          schedule_weekdays: number[] | null;
          total_completed: number;
          current_streak: number;
          longest_streak: number;
        }[];
      };
      day_summary: {
        Args: { p_date: string; p_time_zone: string };
        Returns: {
          missions_total: number;
          missions_completed: number;
          missions_skipped: number;
          missions_blocked: number;
          missions_open: number;
          habits_expected: number;
          habits_logged: number;
          xp_awarded: number;
          xp_adjusted: number;
          xp_net: number;
          achievements_unlocked: number;
        }[];
      };
      sync_achievements: {
        Args: Record<string, never>;
        Returns: { unlocked_achievement_id: string; xp_awarded: number }[];
      };
      set_time_zone: { Args: { p_time_zone: string }; Returns: string };
      start_focus_session: {
        Args: { p_intent: string; p_mission_id?: string | null };
        Returns: string;
      };
      end_focus_session: {
        Args: { p_session_id: string; p_discard?: boolean };
        Returns: { session_id: string; elapsed_seconds: number; already_ended: boolean }[];
      };
      focus_summary: {
        Args: { p_date: string; p_time_zone: string };
        Returns: {
          sessions_total: number;
          sessions_completed: number;
          sessions_discarded: number;
          sessions_open: number;
          focused_seconds: number;
        }[];
      };
      reorder_missions: {
        Args: { p_mission_date: string; p_ids: string[] };
        Returns: number;
      };
      analytics_range: {
        Args: { p_from: string; p_to: string; p_time_zone: string };
        Returns: {
          day: string;
          xp_awarded: number;
          xp_adjusted: number;
          xp_net: number;
          missions_total: number;
          missions_completed: number;
          missions_skipped: number;
          missions_blocked: number;
          missions_open: number;
          habits_expected: number;
          habits_logged: number;
          steps_completed: number;
          focus_sessions: number;
          focus_completed: number;
          focus_seconds: number;
          achievements_unlocked: number;
        }[];
      };
      set_ai_preferences: {
        Args: { p_interests: string[]; p_about: string | null; p_auto_side_quests: boolean; p_daily_side_quest_count: number };
        Returns: undefined;
      };
      record_ai_run: {
        Args: { p_kind: AiRunKind; p_model: string | null; p_ok: boolean; p_detail: string | null };
        Returns: undefined;
      };
      offer_side_quests: {
        Args: { p_offers: Json; p_model: string | null };
        Returns: number;
      };
      create_device_connection: { Args: { p_label: string }; Returns: string };
      check_in: { Args: { p_place_id: string; p_date?: string | null; p_note?: string | null }; Returns: number };
      undo_visit: { Args: { p_visit_id: string }; Returns: undefined };
      place_summary: {
        Args: Record<PropertyKey, never>;
        Returns: { place_id: string; total: number; last_visit: string | null; weeks: Record<string, number> }[];
      };
      save_journal: {
        Args: { p_date: string; p_mood: number | null; p_grateful: string | null; p_learned: string | null; p_body: string | null; p_expected?: string | null };
        Returns: number;
      };
      append_journal: { Args: { p_date: string; p_field: "grateful" | "learned" | "body"; p_text: string }; Returns: number };
      add_card: { Args: { p_subject_id: string; p_question: string; p_answer: string }; Returns: string };
      review_card: { Args: { p_card_id: string; p_result: "again" | "good" | "easy" }; Returns: number };
      learning_summary: {
        Args: { p_today: string };
        Returns: {
          subject_id: string;
          cards: number;
          due: number;
          known: number;
          minutes_week: number;
          minutes_total: number;
          last_studied: string | null;
        }[];
      };
      finish_list_item: { Args: { p_item_id: string; p_takeaway?: string | null; p_paid_minor?: number | null }; Returns: number };
      reopen_list_item: { Args: { p_item_id: string }; Returns: undefined };
      add_saving: { Args: { p_goal_id: string; p_amount_minor: number }; Returns: number };
      split_bill: {
        Args: { p_total_minor: number; p_people: string[]; p_category?: string | null; p_note?: string | null; p_date?: string | null };
        Returns: string;
      };
      rename_spending_category: { Args: { p_id: string; p_name: string }; Returns: undefined };
      finish_welcome: { Args: Record<string, never>; Returns: undefined };
      money_totals: {
        Args: { p_from: string; p_to: string };
        Returns: { month: string; kind: MoneyKind; category: string; total_minor: number; entries: number }[];
      };
      revoke_device_connection: { Args: { p_id: string }; Returns: undefined };
      accept_side_quest: { Args: { p_side_quest_id: string }; Returns: undefined };
      decline_side_quest: { Args: { p_side_quest_id: string }; Returns: undefined };
      complete_side_quest: { Args: { p_side_quest_id: string; p_evidence: string }; Returns: number };
    };
    Enums: {
      quest_kind: QuestKind;
      evidence_type: EvidenceType;
      xp_source: XpSource;
      mission_status: MissionStatus;
      side_quest_status: SideQuestStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Views<T extends keyof Database["public"]["Views"]> = Database["public"]["Views"][T]["Row"];
