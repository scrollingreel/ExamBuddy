"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { API_BASE_URL } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import {
    ArrowLeft,
    Award,
    CheckCircle2,
    ChevronRight,
    Eye,
    HelpCircle,
    Loader2,
    PlayCircle,
    ThumbsUp,
    XCircle,
} from "lucide-react";

interface VideoItem {
    id: string;
    video_id: string;
    video_title: string;
    duration?: string;
    thumbnail_url?: string;
    position: number;
    is_completed: boolean;
    quiz_score: number | null;
    quiz_total: number | null;
}

interface Milestone {
    module: string;
    description: string;
    video_ids: string[];
}

interface RoadmapDetail {
    id: string;
    topic: string;
    playlist_id: string;
    playlist_title: string;
    channel_name: string;
    total_views: number;
    total_likes: number;
    video_count: number;
    completed_count: number;
    progress_pct: number;
    avg_quiz_pct: number | null;
    milestones: Milestone[];
    videos: VideoItem[];
}

interface QuizQuestion {
    question: string;
    options: string[];
}

interface QuizResultItem {
    question: string;
    selected_index: number;
    correct_index: number;
    is_correct: boolean;
    explanation: string;
}

function formatCompact(n: number): string {
    if (!n) return "0";
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toString();
}

export default function RoadmapDetailPage() {
    const params = useParams();
    const roadmapId = params?.id as string;

    const [roadmap, setRoadmap] = useState<RoadmapDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
    const [togglingId, setTogglingId] = useState<string | null>(null);

    // Quiz State
    const [quizLoading, setQuizLoading] = useState(false);
    const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
    const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
    const [quizSubmitting, setQuizSubmitting] = useState(false);
    const [quizOutcome, setQuizOutcome] = useState<{
        score: number;
        total: number;
        passed: boolean;
        results: QuizResultItem[];
    } | null>(null);

    const fetchRoadmap = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/learning/roadmaps/${roadmapId}`);
            if (res.ok) {
                const data: RoadmapDetail = await res.json();
                setRoadmap(data);
                if (!activeVideoId && data.videos.length > 0) {
                    const firstIncomplete = data.videos.find((v) => !v.is_completed);
                    setActiveVideoId((firstIncomplete || data.videos[0]).video_id);
                }
            }
        } catch (err) {
            console.error("Failed to load roadmap", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (roadmapId) {
            fetchRoadmap();
        }
    }, [roadmapId]);

    // Reset quiz when switching videos
    useEffect(() => {
        setQuizQuestions([]);
        setSelectedAnswers([]);
        setQuizOutcome(null);
    }, [activeVideoId]);

    const handleToggleVideo = async (videoId: string) => {
        if (!roadmap) return;
        setTogglingId(videoId);
        try {
            const res = await fetch(
                `${API_BASE_URL}/learning/roadmaps/${roadmap.id}/videos/${videoId}/toggle`,
                { method: "POST" }
            );
            if (res.ok) {
                const updated = await res.json();
                setRoadmap((prev) => {
                    if (!prev) return prev;
                    const videos = prev.videos.map((v) =>
                        v.video_id === videoId ? { ...v, is_completed: updated.is_completed } : v
                    );
                    const completed_count = videos.filter((v) => v.is_completed).length;
                    const progress_pct =
                        videos.length > 0 ? Math.round((completed_count / videos.length) * 100) : 0;
                    return { ...prev, videos, completed_count, progress_pct };
                });
            }
        } catch (err) {
            console.error("Failed to toggle video", err);
        } finally {
            setTogglingId(null);
        }
    };

    const handleLoadQuiz = async () => {
        if (!roadmap || !activeVideoId) return;
        setQuizLoading(true);
        setQuizOutcome(null);
        try {
            const res = await fetch(
                `${API_BASE_URL}/learning/roadmaps/${roadmap.id}/videos/${activeVideoId}/quiz`
            );
            if (res.ok) {
                const data = await res.json();
                setQuizQuestions(data.questions || []);
                setSelectedAnswers(new Array((data.questions || []).length).fill(-1));
            }
        } catch (err) {
            console.error("Failed to load quiz", err);
        } finally {
            setQuizLoading(false);
        }
    };

    const handleSubmitQuiz = async () => {
        if (!roadmap || !activeVideoId) return;
        if (selectedAnswers.some((a) => a === -1)) {
            alert("Please answer all questions before submitting.");
            return;
        }
        setQuizSubmitting(true);
        try {
            const res = await fetch(
                `${API_BASE_URL}/learning/roadmaps/${roadmap.id}/videos/${activeVideoId}/quiz/submit`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ answers: selectedAnswers }),
                }
            );
            if (res.ok) {
                const data = await res.json();
                setQuizOutcome({
                    score: data.score,
                    total: data.total,
                    passed: data.passed,
                    results: data.results,
                });
                setRoadmap((prev) => {
                    if (!prev) return prev;
                    const videos = prev.videos.map((v) =>
                        v.video_id === activeVideoId
                            ? {
                                  ...v,
                                  is_completed: data.is_completed,
                                  quiz_score: data.score,
                                  quiz_total: data.total,
                              }
                            : v
                    );
                    const completed_count = videos.filter((v) => v.is_completed).length;
                    const progress_pct =
                        videos.length > 0 ? Math.round((completed_count / videos.length) * 100) : 0;
                    const scored = videos.filter((v) => v.quiz_score !== null && v.quiz_total);
                    const avg_quiz_pct = scored.length
                        ? Math.round(
                              scored.reduce(
                                  (acc, v) => acc + ((v.quiz_score || 0) / (v.quiz_total || 1)) * 100,
                                  0
                              ) / scored.length
                          )
                        : null;
                    return { ...prev, videos, completed_count, progress_pct, avg_quiz_pct };
                });
            }
        } catch (err) {
            console.error("Failed to submit quiz", err);
        } finally {
            setQuizSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="flex h-[300px] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
            </div>
        );
    }

    if (!roadmap) {
        return (
            <div className="space-y-4">
                <Link href="/dashboard/learning">
                    <Button variant="ghost" size="sm">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Learning Roadmap
                    </Button>
                </Link>
                <p className="text-muted-foreground">Roadmap not found.</p>
            </div>
        );
    }

    const activeVideo = roadmap.videos.find((v) => v.video_id === activeVideoId) || roadmap.videos[0];
    const activeIndex = roadmap.videos.findIndex((v) => v.video_id === activeVideo?.video_id);
    const nextVideo =
        activeIndex >= 0 && activeIndex + 1 < roadmap.videos.length
            ? roadmap.videos[activeIndex + 1]
            : null;

    const videoMap = new Map(roadmap.videos.map((v) => [v.video_id, v]));

    return (
        <div className="space-y-6">
            {/* Top Navigation & Progress Header */}
            <div className="flex flex-col gap-4">
                <div>
                    <Link href="/dashboard/learning">
                        <Button variant="ghost" size="sm" className="-ml-2 mb-2">
                            <ArrowLeft className="mr-2 h-4 w-4" /> All Roadmaps
                        </Button>
                    </Link>
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                        <div>
                            <h2 className="text-2xl font-bold tracking-tight">{roadmap.playlist_title}</h2>
                            <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-muted-foreground">
                                <span>{roadmap.channel_name}</span>
                                <span className="flex items-center gap-1">
                                    <Eye className="h-3.5 w-3.5 text-blue-500" />
                                    {formatCompact(roadmap.total_views)} views
                                </span>
                                <span className="flex items-center gap-1">
                                    <ThumbsUp className="h-3.5 w-3.5 text-green-500" />
                                    {formatCompact(roadmap.total_likes)} likes
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="text-sm px-3 py-1">
                                {roadmap.completed_count} / {roadmap.video_count} Completed ({roadmap.progress_pct}%)
                            </Badge>
                            {roadmap.avg_quiz_pct !== null && (
                                <Badge variant="outline" className="text-sm px-3 py-1">
                                    <Award className="mr-1 h-3.5 w-3.5 text-amber-500" />
                                    Quiz Avg: {roadmap.avg_quiz_pct}%
                                </Badge>
                            )}
                        </div>
                    </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                        className="h-full bg-indigo-600 transition-all duration-300"
                        style={{ width: `${roadmap.progress_pct}%` }}
                    />
                </div>
            </div>

            {/* Main 2-Column Layout */}
            <div className="grid gap-6 lg:grid-cols-12">
                {/* Left: Video Player + Post-Video Quiz */}
                <div className="lg:col-span-7 space-y-6">
                    {activeVideo && (
                        <Card className="overflow-hidden">
                            <div className="aspect-video w-full bg-black">
                                <iframe
                                    src={`https://www.youtube.com/embed/${activeVideo.video_id}`}
                                    title={activeVideo.video_title}
                                    className="h-full w-full border-0"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                />
                            </div>
                            <CardHeader className="pb-3">
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                    <div>
                                        <CardTitle className="text-lg">
                                            {activeVideo.position + 1}. {activeVideo.video_title}
                                        </CardTitle>
                                        <CardDescription>
                                            {activeVideo.is_completed ? "Completed" : "In progress"}
                                            {activeVideo.quiz_score !== null && activeVideo.quiz_total
                                                ? ` • Last Quiz Score: ${activeVideo.quiz_score}/${activeVideo.quiz_total}`
                                                : ""}
                                        </CardDescription>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            variant={activeVideo.is_completed ? "secondary" : "outline"}
                                            size="sm"
                                            disabled={togglingId === activeVideo.video_id}
                                            onClick={() => handleToggleVideo(activeVideo.video_id)}
                                        >
                                            <CheckCircle2 className="mr-2 h-4 w-4" />
                                            {activeVideo.is_completed ? "Completed" : "Mark Complete"}
                                        </Button>
                                        {nextVideo && (
                                            <Button
                                                size="sm"
                                                onClick={() => setActiveVideoId(nextVideo.video_id)}
                                            >
                                                Next
                                                <ChevronRight className="ml-1 h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </CardHeader>
                        </Card>
                    )}

                    {/* Topic Quiz Section */}
                    {activeVideo && (
                        <Card>
                            <CardHeader>
                                <div className="flex items-center justify-between gap-2">
                                    <div>
                                        <CardTitle className="text-lg flex items-center gap-2">
                                            <HelpCircle className="h-5 w-5 text-indigo-600" />
                                            Post-Video Topic Quiz
                                        </CardTitle>
                                        <CardDescription>
                                            Test your understanding of &ldquo;{activeVideo.video_title}&rdquo;
                                        </CardDescription>
                                    </div>
                                    {quizQuestions.length === 0 && (
                                        <Button onClick={handleLoadQuiz} disabled={quizLoading}>
                                            {quizLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                            Take Quiz
                                        </Button>
                                    )}
                                </div>
                            </CardHeader>

                            {quizQuestions.length > 0 && (
                                <CardContent className="space-y-6">
                                    {quizQuestions.map((q, qIdx) => {
                                        const resItem = quizOutcome?.results[qIdx];
                                        return (
                                            <div key={qIdx} className="space-y-2 border-b pb-4 last:border-b-0">
                                                <p className="font-medium text-sm">
                                                    {qIdx + 1}. {q.question}
                                                </p>
                                                <div className="grid gap-2">
                                                    {q.options.map((opt, optIdx) => {
                                                        const isSelected = selectedAnswers[qIdx] === optIdx;
                                                        const isCorrectOption = resItem?.correct_index === optIdx;
                                                        let btnClass =
                                                            "justify-start text-left h-auto py-2.5 px-3 font-normal whitespace-normal";
                                                        if (resItem) {
                                                            if (isCorrectOption) {
                                                                btnClass +=
                                                                    " border-green-500 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200";
                                                            } else if (isSelected && !resItem.is_correct) {
                                                                btnClass +=
                                                                    " border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200";
                                                            }
                                                        }

                                                        return (
                                                            <Button
                                                                key={optIdx}
                                                                type="button"
                                                                variant={isSelected && !resItem ? "default" : "outline"}
                                                                className={btnClass}
                                                                disabled={!!quizOutcome}
                                                                onClick={() => {
                                                                    const copy = [...selectedAnswers];
                                                                    copy[qIdx] = optIdx;
                                                                    setSelectedAnswers(copy);
                                                                }}
                                                            >
                                                                {opt}
                                                            </Button>
                                                        );
                                                    })}
                                                </div>
                                                {resItem && resItem.explanation && (
                                                    <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1.5">
                                                        {resItem.is_correct ? (
                                                            <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" />
                                                        ) : (
                                                            <XCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                                                        )}
                                                        <span>{resItem.explanation}</span>
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {!quizOutcome ? (
                                        <Button
                                            className="w-full"
                                            onClick={handleSubmitQuiz}
                                            disabled={quizSubmitting}
                                        >
                                            {quizSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                            Submit Quiz
                                        </Button>
                                    ) : (
                                        <div className="rounded-lg border p-4 bg-slate-50 dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                            <div>
                                                <p className="font-semibold">
                                                    Score: {quizOutcome.score} / {quizOutcome.total} (
                                                    {quizOutcome.passed ? "Passed!" : "Keep Practicing"})
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    {quizOutcome.passed
                                                        ? "Great job! This lesson has been marked as completed."
                                                        : "Score at least 50% to pass and auto-complete this lesson."}
                                                </p>
                                            </div>
                                            <div className="flex gap-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        setQuizOutcome(null);
                                                        setSelectedAnswers(new Array(quizQuestions.length).fill(-1));
                                                    }}
                                                >
                                                    Retry Quiz
                                                </Button>
                                                {nextVideo && (
                                                    <Button
                                                        size="sm"
                                                        onClick={() => setActiveVideoId(nextVideo.video_id)}
                                                    >
                                                        Next Lesson
                                                        <ChevronRight className="ml-1 h-4 w-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </CardContent>
                            )}
                        </Card>
                    )}
                </div>

                {/* Right: Structured Roadmap with Checkboxes */}
                <div className="lg:col-span-5 space-y-4">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-lg">Course Roadmap</CardTitle>
                            <CardDescription>
                                Check off videos as you finish them or pass their topic quiz.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5 max-h-[75vh] overflow-y-auto pr-2">
                            {(roadmap.milestones.length > 0
                                ? roadmap.milestones
                                : [
                                      {
                                          module: "All Lessons",
                                          description: "Complete each lesson in order.",
                                          video_ids: roadmap.videos.map((v) => v.video_id),
                                      },
                                  ]
                            ).map((milestone, mIdx) => {
                                const modVideos = milestone.video_ids
                                    .map((vid) => videoMap.get(vid))
                                    .filter((v): v is VideoItem => Boolean(v));
                                if (modVideos.length === 0) return null;
                                const modDone = modVideos.filter((v) => v.is_completed).length;

                                return (
                                    <div key={mIdx} className="space-y-2">
                                        <div className="flex items-center justify-between border-b pb-1.5">
                                            <div>
                                                <h4 className="font-semibold text-sm">{milestone.module}</h4>
                                                {milestone.description && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {milestone.description}
                                                    </p>
                                                )}
                                            </div>
                                            <Badge variant="outline" className="text-xs shrink-0">
                                                {modDone}/{modVideos.length}
                                            </Badge>
                                        </div>
                                        <div className="space-y-1.5">
                                            {modVideos.map((vid) => {
                                                const isActive = vid.video_id === activeVideo?.video_id;
                                                return (
                                                    <div
                                                        key={vid.video_id}
                                                        className={`flex items-start gap-3 rounded-md border p-2.5 transition-colors ${
                                                            isActive
                                                                ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30"
                                                                : "hover:bg-slate-50 dark:hover:bg-slate-900"
                                                        }`}
                                                    >
                                                        <Checkbox
                                                            checked={vid.is_completed}
                                                            disabled={togglingId === vid.video_id}
                                                            onCheckedChange={() => handleToggleVideo(vid.video_id)}
                                                            className="mt-0.5"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => setActiveVideoId(vid.video_id)}
                                                            className="flex-1 text-left space-y-1"
                                                        >
                                                            <p
                                                                className={`text-sm font-medium leading-snug ${
                                                                    vid.is_completed
                                                                        ? "line-through text-muted-foreground"
                                                                        : ""
                                                                }`}
                                                            >
                                                                {vid.position + 1}. {vid.video_title}
                                                            </p>
                                                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                                <span className="flex items-center gap-1">
                                                                    <PlayCircle className="h-3 w-3" />
                                                                    {vid.duration || "Video"}
                                                                </span>
                                                                {vid.quiz_score !== null && vid.quiz_total && (
                                                                    <Badge variant="secondary" className="text-[10px] py-0 px-1.5">
                                                                        Quiz: {vid.quiz_score}/{vid.quiz_total}
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
