import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Settings } from "@/lib/settings-model";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  rating: integer("rating").notNull().default(1200),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Validated per-account preference document; guest preferences remain in localStorage. */
export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  settings: jsonb("settings").$type<Settings>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Live online games. The server is the only authority for moves, clocks and results. */
export const games = pgTable(
  "games",
  {
    id: text("id").primaryKey(), // short room code, e.g. "K7QX2M"
    whiteId: uuid("white_id").references(() => users.id, { onDelete: "set null" }),
    blackId: uuid("black_id").references(() => users.id, { onDelete: "set null" }),
    status: text("status").notNull().default("waiting"), // waiting | active | finished
    moves: jsonb("moves").$type<string[]>().notNull().default([]), // SAN list
    fen: text("fen").notNull(),
    result: text("result"), // 1-0 | 0-1 | 1/2-1/2
    termination: text("termination"),
    baseMs: integer("base_ms").notNull(),
    incrementMs: integer("increment_ms").notNull(),
    whiteTimeMs: integer("white_time_ms").notNull(),
    blackTimeMs: integer("black_time_ms").notNull(),
    lastMoveAt: timestamp("last_move_at", { withTimezone: true }),
    drawOfferBy: text("draw_offer_by"), // w | b | null
    rematchOfferBy: text("rematch_offer_by"), // w | b | null
    rematchGameId: text("rematch_game_id"),
    whiteSeenAt: timestamp("white_seen_at", { withTimezone: true }),
    blackSeenAt: timestamp("black_seen_at", { withTimezone: true }),
    whiteRatingDelta: integer("white_rating_delta"),
    blackRatingDelta: integer("black_rating_delta"),
    finalized: boolean("finalized").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("games_white_idx").on(t.whiteId), index("games_black_idx").on(t.blackId)],
);

/** Per-user saved game records (history). Includes local, computer, imported and online games. */
export const savedGames = pgTable(
  "saved_games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pgn: text("pgn").notNull(),
    white: text("white").notNull(),
    black: text("black").notNull(),
    result: text("result").notNull(),
    termination: text("termination"),
    mode: text("mode").notNull(), // local | computer | online | import
    userColor: text("user_color"), // w | b | null (both/unknown)
    onlineGameId: text("online_game_id"),
    timeControl: text("time_control"),
    analysis: jsonb("analysis"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("saved_user_idx").on(t.userId)],
);
