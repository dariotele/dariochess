"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageLoading } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { ProfileView } from "@/components/ProfileView";

export default function MyProfile() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/profile");
  }, [user, loading, router]);
  if (!user) return <PageLoading />;
  return <ProfileView username={user.username} own />;
}
