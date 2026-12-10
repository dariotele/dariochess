import { api } from "./api";
import type { GameReview } from "./review";

/** A saved game record, either on the server (logged-in users) or in this browser (guests). */
export interface SavedGame {
  id: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  termination: string | null;
  mode: "local" | "computer" | "online" | "import";
  userColor: "w" | "b" | null;
  timeControl: string | null;
  analysis: GameReview | null;
  createdAt: string;
}

const KEY = "gambit.games.v1";

function readLocal(): SavedGame[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as SavedGame[];
  } catch {
    return [];
  }
}
function writeLocal(games: SavedGame[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(games.slice(0, 100)));
  } catch {
    /* quota exceeded: ignore */
  }
}

export type NewSavedGame = Omit<SavedGame, "id" | "analysis" | "createdAt">;

/** Saves a game. Returns the id usable at /review/[id]. */
export async function saveGame(g: NewSavedGame, loggedIn: boolean): Promise<string> {
  if (loggedIn) {
    const r = await api<{ id: string }>("/api/saved", { method: "POST", json: g });
    return r.id;
  }
  const id = `local_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const all = readLocal();
  all.unshift({ ...g, id, analysis: null, createdAt: new Date().toISOString() });
  writeLocal(all);
  return id;
}

export async function listGames(loggedIn: boolean): Promise<SavedGame[]> {
  const local = readLocal();
  if (!loggedIn) return local;
  const r = await api<{ games: SavedGame[] }>("/api/saved");
  return [...r.games, ...local].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
}

export async function getGame(id: string): Promise<SavedGame | null> {
  if (id.startsWith("local_")) return readLocal().find((g) => g.id === id) ?? null;
  const r = await api<{ game: SavedGame }>(`/api/saved/${id}`);
  return r.game;
}

export async function saveAnalysis(id: string, analysis: GameReview): Promise<void> {
  if (id.startsWith("local_")) {
    const all = readLocal();
    const g = all.find((x) => x.id === id);
    if (g) {
      g.analysis = analysis;
      writeLocal(all);
    }
    return;
  }
  await api(`/api/saved/${id}`, { method: "PUT", json: { analysis } });
}

export async function deleteGame(id: string): Promise<void> {
  if (id.startsWith("local_")) {
    writeLocal(readLocal().filter((g) => g.id !== id));
    return;
  }
  await api(`/api/saved/${id}`, { method: "DELETE" });
}
