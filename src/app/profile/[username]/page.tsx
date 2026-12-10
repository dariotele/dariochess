import { ProfileView } from "@/components/ProfileView";

export default async function Profile({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return <ProfileView username={decodeURIComponent(username)} />;
}
