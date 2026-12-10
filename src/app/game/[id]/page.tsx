import { OnlineGame } from "@/components/play/OnlineGame";

export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OnlineGame key={id} id={id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12)} />;
}
