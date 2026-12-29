"use client";

import { API_BASE_URL } from "@/lib/config";

import { useState, useEffect } from "react";
import { useProfile } from "@/hooks/use-profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Book, Download, FileText, Loader2, Plus, Search, ArrowUpDown, Eye, Share2 } from "lucide-react";
import { VoteControl } from "@/components/notes/vote-control";
import { ReviewSection } from "@/components/notes/review-section";
import { NoteViewer } from "@/components/notes/note-viewer"; // [NEW]
import { LoginRequiredDialog } from "@/components/auth/login-required-dialog";

interface Note {
    id: string;
    title: string;
    subject: string;
    branch: string;
    semester: number;
    file_url: string;
    is_premium: boolean;
    uploaded_by: string;
    status: string;
    created_at: string;
    vote_count?: number;
    rating?: number;
    rating_count?: number;
}

export default function NotesPage() {
    const [notes, setNotes] = useState<Note[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [isDialogOpen, setIsDialogOpen] = useState(false);

    // Viewer State [NEW]
    const [viewingNote, setViewingNote] = useState<Note | null>(null);
    const [showLoginDialog, setShowLoginDialog] = useState(false);

    // Upload Form State
    const [uploadLoading, setUploadLoading] = useState(false);
    const [formData, setFormData] = useState({
        title: "",
        branch: "CSE",
        semester: 1,
        subject: "",
    });
    const [file, setFile] = useState<File | null>(null);

    const [selectedSemester, setSelectedSemester] = useState<number | "ALL">("ALL");
    const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
    const [sortBy, setSortBy] = useState<"newest" | "rating">("newest");

    const { user, isGuest, loading: profileLoading } = useProfile();
    const [initDone, setInitDone] = useState(false);

    // Fetch User Profile first
    useEffect(() => {
        if (!profileLoading && !initDone) {
            if (user?.semester) {
                setSelectedSemester(user.semester);
                fetchNotes(user.semester);
            } else {
                fetchNotes();
            }
            // If user has branch, we could set it here, but we'll stick to ALL by default for broader discovery unless requested.
            setInitDone(true);
        }
    }, [profileLoading, user, initDone]);

    // Auto-open note if ID is in URL
    useEffect(() => {
        if (!isLoading && notes.length > 0) {
            const params = new URLSearchParams(window.location.search);
            const viewId = params.get("id");
            if (viewId && !viewingNote) {
                const noteToView = notes.find(n => n.id === viewId);
                if (noteToView) {
                    setViewingNote(noteToView);
                }
            }
        }
    }, [isLoading, notes, viewingNote]);

    const fetchNotes = async (
        semester: number | "ALL" = selectedSemester,
        sortMethod: "newest" | "rating" = sortBy,
        branch: string = selectedBranch
    ) => {
        setIsLoading(true);
        const semToFetch = semester !== undefined ? semester : selectedSemester;
        const branchToFetch = branch !== undefined ? branch : selectedBranch;
        const cacheKey = `notes_cache_${semToFetch}_${sortMethod}_${branchToFetch}`;

        // [CACHE] Try load
        const cached = sessionStorage.getItem(cacheKey);
        let cacheHit = false;
        if (cached) {
            try {
                const { data, timestamp } = JSON.parse(cached);
                // Valid for 5 mins
                if (Date.now() - timestamp < 300000) {
                    setNotes(data);
                    setIsLoading(false);
                    cacheHit = true;
                }
            } catch (e) { sessionStorage.removeItem(cacheKey); }
        }

        try {
            let url = `${API_BASE_URL}/notes/?category=NOTE&sort_by=${sortMethod}`;
            if (semToFetch !== "ALL") {
                url += `&semester=${semToFetch}`;
            }
            if (branchToFetch !== "ALL") {
                url += `&branch=${branchToFetch}`;
            }

            const token = localStorage.getItem("token");
            const headers: HeadersInit = {};
            if (token) {
                headers["Authorization"] = `Bearer ${token}`;
            }

            const res = await fetch(url, { headers });
            if (res.ok) {
                const data = await res.json();
                setNotes(data);
                // [CACHE] Save
                sessionStorage.setItem(cacheKey, JSON.stringify({
                    data, timestamp: Date.now()
                }));
            }
        } catch (error) {
            console.error("Failed to fetch notes", error);
        } finally {
            setIsLoading(false);
        }
    };

    const handleUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!file) return;

        setUploadLoading(true);
        const data = new FormData();
        data.append("title", formData.title);
        data.append("branch", formData.branch);
        data.append("semester", formData.semester.toString());
        data.append("subject", formData.subject);
        data.append("file", file);

        // Get token
        const token = localStorage.getItem("token");

        try {
            const res = await fetch(`${API_BASE_URL}/notes/upload`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`
                },
                body: data,
            });

            if (res.ok) {
                setIsDialogOpen(false);
                fetchNotes(); // Refresh list
                setFormData({ title: "", branch: "CSE", semester: 1, subject: "" });
                setFile(null);
            } else {
                alert("Failed to upload note");
            }
        } catch (error) {
            console.error(error);
            alert("Error uploading note");
        } finally {
            setUploadLoading(false);
        }
    };

    const filteredNotes = notes.filter(
        (note) =>
            note.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            note.subject.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Notes Library</h2>
                    <p className="text-muted-foreground">
                        Browse and download verified study materials.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                        <DialogTrigger asChild>
                            <Button>
                                <Plus className="mr-2 h-4 w-4" /> Upload Note
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[425px]">
                            <form onSubmit={handleUpload}>
                                <DialogHeader>
                                    <DialogTitle>Upload Note</DialogTitle>
                                    <DialogDescription>
                                        Share your notes with the community. They will be reviewed by admin.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="grid gap-4 py-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="title">Title</Label>
                                        <Input
                                            id="title"
                                            value={formData.title}
                                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                            placeholder="e.g. Unit 1 Notes"
                                            required
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="grid gap-2">
                                            <Label htmlFor="branch">Branch</Label>
                                            <select
                                                id="branch"
                                                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300"
                                                value={formData.branch}
                                                onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                                            >
                                                <option value="CSE">CSE</option>
                                                <option value="CSE and Allied">CSE and Allied</option>
                                                <option value="IT">IT</option>
                                                <option value="ECE">ECE</option>
                                                <option value="ME">ME</option>
                                                <option value="CE">CE</option>
                                                <option value="EN">EN</option>
                                            </select>
                                        </div>
                                        <div className="grid gap-2">
                                            <Label htmlFor="semester">Semester</Label>
                                            <Input
                                                id="semester"
                                                type="number"
                                                min={1}
                                                max={8}
                                                value={formData.semester}
                                                onChange={(e) => setFormData({ ...formData, semester: parseInt(e.target.value) })}
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="subject">Subject</Label>
                                        <Input
                                            id="subject"
                                            value={formData.subject}
                                            onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                                            placeholder="e.g. Data Structures"
                                            required
                                        />
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="file">File (PDF/Image)</Label>
                                        <Input
                                            id="file"
                                            type="file"
                                            onChange={(e) => setFile(e.target.files?.[0] || null)}
                                            required
                                        />
                                    </div>
                                </div>
                                <DialogFooter>
                                    <Button type="submit" disabled={uploadLoading}>
                                        {uploadLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        Upload
                                    </Button>
                                </DialogFooter>
                            </form>
                        </DialogContent>
                    </Dialog>
                </div>
            </div>

            <div className="flex flex-col md:flex-row items-center gap-4">
                <div className="relative flex-1 w-full md:w-auto">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        type="search"
                        placeholder="Search by title..."
                        className="pl-8 sm:w-[300px]"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>

                <div className="w-full md:w-[180px] relative">
                    <select
                        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300 appearance-none"
                        value={sortBy}
                        onChange={(e) => {
                            const val = e.target.value as "newest" | "rating";
                            setSortBy(val);
                            fetchNotes(selectedSemester, val);
                        }}
                    >
                        <option value="newest">Newest First</option>
                        <option value="rating">Highest Rated</option>
                    </select>
                    <ArrowUpDown className="absolute right-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
                </div>

                <div className="w-full md:w-[200px]">
                    <select
                        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300"
                        value={selectedBranch}
                        onChange={(e) => {
                            const val = e.target.value;
                            setSelectedBranch(val);
                            fetchNotes(selectedSemester, undefined, val);
                        }}
                    >
                        <option value="ALL">All Branches</option>
                        <option value="CSE">CSE</option>
                        <option value="CSE and Allied">CSE and Allied</option>
                        <option value="IT">IT</option>
                        <option value="ECE">ECE</option>
                        <option value="ME">ME</option>
                        <option value="CE">CE</option>
                        <option value="EN">EN</option>
                    </select>
                </div>

                <div className="w-full md:w-[200px]">
                    <select
                        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300"
                        value={selectedSemester}
                        onChange={(e) => {
                            const val = e.target.value === "ALL" ? "ALL" : parseInt(e.target.value);
                            setSelectedSemester(val);
                            fetchNotes(val, undefined, selectedBranch);
                        }}
                    >
                        <option value="ALL">All Semesters</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                            <option key={s} value={s}>Semester {s}</option>
                        ))}
                    </select>
                </div>
            </div>

            {isLoading ? (
                <div className="flex h-[200px] items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
                </div>
            ) : filteredNotes.length === 0 ? (
                <div className="flex h-[200px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
                    <FileText className="h-8 w-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">No notes found.</p>
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {filteredNotes.map((note) => (
                        <Card key={note.id}>
                            <CardHeader className="pb-3">
                                <div className="flex items-start justify-between">
                                    <div className="space-y-1">
                                        <CardTitle className="line-clamp-1 text-base">
                                            {note.title}
                                        </CardTitle>
                                        <CardDescription className="line-clamp-1">
                                            {note.subject}
                                        </CardDescription>
                                    </div>
                                    <div className="rounded-full bg-slate-100 p-2 dark:bg-slate-800">
                                        <Book className="h-4 w-4 text-slate-500" />
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="pb-3">
                                <div className="flex gap-2 text-xs text-muted-foreground">
                                    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium dark:bg-slate-800">
                                        {note.branch}
                                    </span>
                                    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium dark:bg-slate-800">
                                        Sem {note.semester}
                                    </span>
                                </div>
                            </CardContent>
                            <CardFooter className="flex flex-wrap justify-between gap-2 border-t pt-3">
                                {/* Interactions */}
                                <VoteControl
                                    noteId={note.id}
                                    initialVoteCount={note.vote_count || 0}
                                    initialUserVote={0} /** TODO: Fetch user vote status if possible, currently separate API call or need logic */
                                />

                                <div className="flex flex-wrap gap-2">
                                    <ReviewSection
                                        noteId={note.id}
                                        noteTitle={note.title}
                                        initialRating={note.rating || 0}
                                        initialRatingCount={note.rating_count || 0}
                                    />
                                    {note.file_url === "LOCKED" ? (
                                        <Button variant="secondary" size="sm" className="bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-100" asChild>
                                            <a href="/dashboard/subscription">
                                                <Book className="mr-2 h-4 w-4" /> Unlock
                                            </a>
                                        </Button>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {/* Show View button for ALL notes that are not locked */}
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => setViewingNote(note)}
                                            >
                                                <Eye className="mr-2 h-4 w-4" /> View
                                            </Button>

                                            <Button variant="outline" size="sm" onClick={() => {
                                                const shareUrl = `${window.location.origin}/dashboard/notes?id=${note.id}`;
                                                navigator.clipboard.writeText(shareUrl);
                                                alert("Link copied to clipboard!");
                                            }}>
                                                <Share2 className="mr-2 h-4 w-4" /> Share
                                            </Button>
                                            {isGuest || !user ? (
                                                <Button
                                                    variant={note.is_premium ? "default" : "outline"}
                                                    size="sm"
                                                    onClick={() => setShowLoginDialog(true)}
                                                >
                                                    <Download className="mr-2 h-4 w-4" /> Download
                                                </Button>
                                            ) : (
                                                <Button variant={note.is_premium ? "default" : "outline"} size="sm" asChild>
                                                    <a href={note.file_url} download target="_blank" rel="noopener noreferrer">
                                                        <Download className="mr-2 h-4 w-4" /> Download
                                                    </a>
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </CardFooter>
                        </Card>
                    ))}
                </div>
            )}

            {/* Note Viewer Modal */}
            {viewingNote && (
                <NoteViewer
                    isOpen={!!viewingNote}
                    onClose={() => {
                        setViewingNote(null);
                        // Optional: remove query param from URL without reloading
                        const url = new URL(window.location.href);
                        url.searchParams.delete('id');
                        window.history.pushState({}, '', url);
                    }}
                    title={viewingNote.title}
                    fileUrl={viewingNote.file_url}
                    isPremium={viewingNote.is_premium}
                    shareUrl={typeof window !== "undefined" ? `${window.location.origin}/dashboard/notes?id=${viewingNote.id}` : undefined}
                />
            )}

            <LoginRequiredDialog
                isOpen={showLoginDialog}
                onClose={() => setShowLoginDialog(false)}
                action="download"
            />
        </div>
    );
}
