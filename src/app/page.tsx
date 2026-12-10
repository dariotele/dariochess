import Link from "next/link";
import { Activity, BarChart3, Cpu, Globe, History, Smartphone, Sparkles, Users } from "lucide-react";
import { Board } from "@/components/Board";

const features = [
  { icon: Cpu, title: "Play Stockfish", text: "Five difficulty levels powered by the real Stockfish 19 engine running in your browser." },
  { icon: Globe, title: "Online multiplayer", text: "Create a private room, share the invite link and play with a friend. The server validates every move and clock." },
  { icon: BarChart3, title: "Full game review", text: "Move-by-move classification — Brilliant to Blunder — with accuracy scores and best continuations." },
  { icon: Activity, title: "Live evaluation bar", text: "A real-time bar driven by genuine Stockfish evaluations, including forced-mate scores." },
  { icon: Users, title: "Local two-player", text: "Pass-and-play on one device with clocks, draw offers and resignation." },
  { icon: History, title: "History & PGN", text: "Every game is saved. Import, export and replay any game in standard PGN." },
  { icon: Sparkles, title: "Beautiful & customisable", text: "Dark and light themes, board colours, piece sets, sounds and animations." },
  { icon: Smartphone, title: "Built for mobile", text: "Touch-friendly drag and tap controls on a fully responsive board." },
];

export default function Home() {
  return (
    <div className="space-y-14">
      <section className="grid items-center gap-8 pt-4 md:grid-cols-2">
        <div className="fade-up space-y-5">
          <span className="inline-block rounded-full bg-accent/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-accent">Free · No download</span>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Play chess.<br />
            <span className="text-accent">Understand every move.</span>
          </h1>
          <p className="max-w-lg text-lg text-muted">
            Challenge Stockfish, play a friend online or on the same device — then let the engine review your game, grade every move and show you what you missed.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/play" className="btn btn-primary !px-6 !py-3 text-base">Play now</Link>
            <Link href="/review" className="btn btn-secondary !px-6 !py-3 text-base">Review a game</Link>
          </div>
        </div>
        <div className="fade-up mx-auto w-full max-w-md" style={{ animationDelay: "0.1s" }}>
          <Board fen="r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 8" orientation="w" movable={null} lastMove={{ from: "d2", to: "d3" }} arrows={[{ from: "d1", to: "c2" }]} animate={false} />
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-extrabold">Everything you need to play and improve</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, text }, i) => (
            <div key={title} className="card fade-up p-5" style={{ animationDelay: `${i * 40}ms` }}>
              <Icon className="mb-3 text-accent" size={26} />
              <h3 className="mb-1 font-extrabold">{title}</h3>
              <p className="text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line pt-6 text-center text-xs text-muted">
        Chess engine: <a className="underline" href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a> (GPLv3) · Openings: lichess-org/chess-openings (CC0) · Pieces: lichess piece sets (see README for licences).
      </footer>
    </div>
  );
}
