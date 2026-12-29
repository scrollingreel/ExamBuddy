"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_BASE_URL } from "@/lib/config";
import { useProfile } from "@/hooks/use-profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import {
    ArrowRight,
    CheckCircle2,
    Eye,
    Loader2,
    Map,
    PlaySquare,
    Search,
    Sparkles,
    ThumbsUp,
    Trash2,
} from "lucide-react";

interface PlaylistResult {
    playlist_id: string;
    title: string;
    channel_name: string;
    thumbnail_url: string;
    video_count: number;
    total_views: number;
    total_likes: number;
}

interface SavedRoadmap {
    id: string;
    topic: string;
    playlist_id: string;
    playlist_title: string;
    channel_name: string;
    thumbnail_url: string;
    total_views: number;
    total_likes: number;
    video_count: number;
    completed_count: number;
    progress_pct: number;
    avg_quiz_pct: number | null;
    created_at: string;
}

const GUEST_ROADMAPS_KEY = "exambuddy_guest_roadmaps";

function formatCompact(n: number): string {
    if (!n) return "0";
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toString();
}

export default function LearningRoadmapPage() {
    const router = useRouter();
    const { user, loading: profileLoading } = useProfile();

    const [topic, setTopic] = useState("");
    const [searchLoading, setSearchLoading] = useState(false);
    const [creatingId, setCreatingId] = useState<string | null>(null);
    const [playlists, setPlaylists] = useState<PlaylistResult[]>([]);
    const [searchError, setSearchError] = useState("");

    const [savedRoadmaps, setSavedRoadmaps] = useState<SavedRoadmap[]>([]);
    const [roadmapsLoading, setRoadmapsLoading] = useState(true);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const fetchSavedRoadmaps = async () => {
        setRoadmapsLoading(true);
        try {
            const token = localStorage.getItem("token");
            const headers: HeadersInit = {};
            let url = `${API_BASE_URL}/learning/roadmaps`;

            if (token && user) {
                headers["Authorization"] = `Bearer ${token}`;
            } else {
                const raw = localStorage.getItem(GUEST_ROADMAPS_KEY);
                const guestIds: string[] = raw ? JSON.parse(raw) : [];
                if (guestIds.length === 0) {
                    setSavedRoadmaps([]);
                    setRoadmapsLoading(false);
                    return;
                }
                url += `?ids=${encodeURIComponent(guestIds.join(","))}`;
            }

            const res = await fetch(url, { headers });
            if (res.ok) {
                setSavedRoadmaps(await res.json());
            }
        } catch (err) {
            console.error("Failed to fetch roadmaps", err);
        } finally {
            setRoadmapsLoading(false);
        }
    };

    useEffect(() => {
        if (!profileLoading) {
            fetchSavedRoadmaps();
        }
    }, [profileLoading, user]);

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!topic.trim()) return;
        setSearchLoading(true);
        setSearchError("");
        try {
            const res = await fetch(
                `${API_BASE_URL}/learning/search?q=${encodeURIComponent(topic.trim())}`
            );
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(
                    errData.detail ||
                        (res.status === 404
                            ? "Learning API not found (backend may still be deploying). Please try again in a minute."
                            : `Failed to search YouTube playlists (HTTP ${res.status})`)
                );
            }
            const data = await res.json();
            setPlaylists(data.playlists || []);
            if (!data.playlists || data.playlists.length === 0) {
                setSearchError("No playlists found for this topic. Try another keyword.");
            }
        } catch (err: any) {
            setSearchError(err.message || "Could not fetch playlists.");
        } finally {
            setSearchLoading(false);
        }
    };

    const handleCreateRoadmap = async (pl: PlaylistResult) => {
        setCreatingId(pl.playlist_id);
        try {
            const token = localStorage.getItem("token");
            const headers: HeadersInit = { "Content-Type": "application/json" };
            if (token && user) {
                headers["Authorization"] = `Bearer ${token}`;
            }

            const res = await fetch(`${API_BASE_URL}/learning/roadmaps`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                    topic: topic.trim() || pl.title,
                    playlist_id: pl.playlist_id,
                    playlist_title: pl.title,
                    channel_name: pl.channel_name,
                    thumbnail_url: pl.thumbnail_url,
                    total_views: pl.total_views,
                    total_likes: pl.total_likes,
                }),
            });

            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.detail || "Failed to generate roadmap");
            }

            const created = await res.json();
            if (!user) {
                const raw = localStorage.getItem(GUEST_ROADMAPS_KEY);
                const guestIds: string[] = raw ? JSON.parse(raw) : [];
                if (!guestIds.includes(created.id)) {
                    guestIds.unshift(created.id);
                    localStorage.setItem(GUEST_ROADMAPS_KEY, JSON.stringify(guestIds));
                }
            }
            router.push(`/dashboard/learning/${created.id}`);
        } catch (err: any) {
            alert(err.message || "Could not create roadmap");
        } finally {
            setCreatingId(null);
        }
    };

    const handleDeleteRoadmap = async (roadmapId: string) => {
        setDeletingId(roadmapId);
        try {
            const token = localStorage.getItem("token");
            const headers: HeadersInit = {};
            if (token && user) {
                headers["Authorization"] = `Bearer ${token}`;
            }
            const res = await fetch(`${API_BASE_URL}/learning/roadmaps/${roadmapId}`, {
                method: "DELETE",
                headers,
            });
            if (!res.ok && res.status !== 404) {
                throw new Error("Failed to remove roadmap");
            }
            setSavedRoadmaps((prev) => prev.filter((r) => r.id !== roadmapId));
            const raw = localStorage.getItem(GUEST_ROADMAPS_KEY);
            if (raw) {
                const guestIds: string[] = JSON.parse(raw);
                localStorage.setItem(
                    GUEST_ROADMAPS_KEY,
                    JSON.stringify(guestIds.filter((id) => id !== roadmapId))
                );
            }
        } catch (err: any) {
            alert(err.message || "Could not remove roadmap");
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-8">
            <div className="flex flex-col gap-2">
                <h2 className="text-3xl font-bold tracking-tight flex items-center gap-2">
                    <Map className="h-7 w-7 text-indigo-600" />
                    Learning Roadmap
                </h2>
                <p className="text-muted-foreground">
                    Search any topic to get top YouTube playlists ranked by views & likes, complete with a step-by-step roadmap, checkboxes, and post-video quizzes.
                </p>
            </div>

            {/* Topic Search */}
            <Card>
                <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-indigo-600" />
                        Find Top YouTube Playlists
                    </CardTitle>
                    <CardDescription>
                        Enter a subject or skill (e.g. DBMS, Data Structures, React, Machine Learning).
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="What do you want to learn?"
                                className="pl-9"
                                value={topic}
                                onChange={(e) => setTopic(e.target.value)}
                                required
                            />
                        </div>
                        <Button type="submit" disabled={searchLoading}>
                            {searchLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Search Playlists
                        </Button>
                    </form>
                    {searchError && (
                        <p className="mt-3 text-sm text-red-500">{searchError}</p>
                    )}
                </CardContent>
            </Card>

            {/* Ranked Search Results */}
            {playlists.length > 0 && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-xl font-semibold">
                            Top Playlists for &ldquo;{topic}&rdquo; (Ranked by Views & Likes)
                        </h3>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {playlists.map((pl, index) => (
                            <Card key={pl.playlist_id} className="flex flex-col overflow-hidden">
                                <div className="relative aspect-video bg-slate-100 dark:bg-slate-900">
                                    {pl.thumbnail_url && (
                                        <img
                                            src={pl.thumbnail_url}
                                            alt={pl.title}
                                            className="h-full w-full object-cover"
                                        />
                                    )}
                                    <Badge className="absolute top-2 left-2 bg-indigo-600 text-white">
                                        #{index + 1} Ranked
                                    </Badge>
                                    {pl.video_count > 0 && (
                                        <Badge variant="secondary" className="absolute bottom-2 right-2">
                                            <PlaySquare className="mr-1 h-3 w-3" />
                                            {pl.video_count} videos
                                        </Badge>
                                    )}
                                </div>
                                <CardHeader className="pb-2">
                                    <CardTitle className="line-clamp-2 text-base">{pl.title}</CardTitle>
                                    <CardDescription>{pl.channel_name}</CardDescription>
                                </CardHeader>
                                <CardContent className="pb-3 mt-auto">
                                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                        <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                                            <Eye className="h-3.5 w-3.5 text-blue-500" />
                                            {formatCompact(pl.total_views)} views
                                        </span>
                                        <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                                            <ThumbsUp className="h-3.5 w-3.5 text-green-500" />
                                            {formatCompact(pl.total_likes)} likes
                                        </span>
                                    </div>
                                </CardContent>
                                <CardFooter className="border-t pt-3">
                                    <Button
                                        className="w-full"
                                        disabled={creatingId === pl.playlist_id}
                                        onClick={() => handleCreateRoadmap(pl)}
                                    >
                                        {creatingId === pl.playlist_id ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Building Roadmap...
                                            </>
                                        ) : (
                                            <>
                                                Start Roadmap
                                                <ArrowRight className="ml-2 h-4 w-4" />
                                            </>
                                        )}
                                    </Button>
                                </CardFooter>
                            </Card>
                        ))}
                    </div>
                </div>
            )}

            {/* Saved Roadmaps & Progress */}
            <div className="space-y-4">
                <h3 className="text-xl font-semibold">Your Learning Roadmaps</h3>
                {roadmapsLoading ? (
                    <div className="flex h-32 items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
                    </div>
                ) : savedRoadmaps.length === 0 ? (
                    <Card className="border-dashed">
                        <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                            <Map className="h-8 w-8 text-muted-foreground mb-2" />
                            <p className="text-sm text-muted-foreground">
                                No roadmaps yet. Search a topic above and click &ldquo;Start Roadmap&rdquo; to begin!
                            </p>
                        </CardContent>
                    </Card>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {savedRoadmaps.map((rm) => (
                            <Card key={rm.id} className="flex flex-col">
                                <CardHeader className="pb-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <CardTitle className="line-clamp-2 text-base">
                                            {rm.playlist_title}
                                        </CardTitle>
                                        <Badge variant="outline">{rm.progress_pct}%</Badge>
                                    </div>
                                    <CardDescription>
                                        Topic: {rm.topic} • {rm.channel_name}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-3 flex-1">
                                    <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-indigo-600 transition-all"
                                            style={{ width: `${rm.progress_pct}%` }}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                                        <span className="flex items-center gap-1">
                                            <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                                            {rm.completed_count} / {rm.video_count} videos
                                        </span>
                                        {rm.avg_quiz_pct !== null && (
                                            <span>Quiz Avg: {rm.avg_quiz_pct}%</span>
                                        )}
                                    </div>
                                </CardContent>
                                <CardFooter className="border-t pt-3 flex gap-2">
                                    <Button variant="secondary" className="flex-1" asChild>
                                        <Link href={`/dashboard/learning/${rm.id}`}>
                                            Continue Learning
                                            <ArrowRight className="ml-2 h-4 w-4" />
                                        </Link>
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        title="Remove playlist"
                                        disabled={deletingId === rm.id}
                                        onClick={() => handleDeleteRoadmap(rm.id)}
                                        className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
                                    >
                                        {deletingId === rm.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Trash2 className="h-4 w-4" />
                                        )}
                                    </Button>
                                </CardFooter>
                            </Card>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
