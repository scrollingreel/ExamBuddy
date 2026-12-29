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
import { Book, Download, FileText, Loader2, Plus, Search, Eye, Share2 } from "lucide-react";
import { NoteViewer } from "@/components/notes/note-viewer";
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
    category: string;
    year?: number;
}

export default function UniversityPapersPage() {
    const [notes, setNotes] = useState<Note[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [isDialogOpen, setIsDialogOpen] = useState(false);

    // Viewer State
    const [viewingNote, setViewingNote] = useState<Note | null>(null);
    const [showLoginDialog, setShowLoginDialog] = useState(false);

    // Upload Form State
    const [uploadLoading, setUploadLoading] = useState(false);
    const [formData, setFormData] = useState({
        title: "",
        branch: "CSE",
        semester: 1,
        subject: "",
        year: new Date().getFullYear().toString(),
    });
    const [file, setFile] = useState<File | null>(null);
    const [selectedSemester, setSelectedSemester] = useState<number | "ALL">("ALL");
    const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
    const [selectedYear, setSelectedYear] = useState<string | "ALL">("ALL");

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
        year: string | "ALL" = selectedYear,
        branch: string = selectedBranch
    ) => {
        setIsLoading(true);
        try {
            let url = `${API_BASE_URL}/notes/?category=UNIVERSITY_PAPER`;
            const semToFetch = semester !== undefined ? semester : selectedSemester;
            const yearToFetch = year !== undefined ? year : selectedYear;
            const branchToFetch = branch !== undefined ? branch : selectedBranch;

            if (semToFetch !== "ALL") {
                url += `&semester=${semToFetch}`;
            }
            if (yearToFetch !== "ALL") {
                url += `&year=${yearToFetch}`;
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
        data.append("category", "UNIVERSITY_PAPER"); // Hardcoded category
        // Default year to current year if not specified, though UI doesn't have year input yet.
        // Ideally we should add year input to this dialog too, but for now let's assume current year or update dialog.
        // Wait, the user asked for filtering, but likely wants to upload with year too.
        // Let's add year input to the upload dialog in this page as well.
        if (formData.year) data.append("year", formData.year);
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
                setFormData({ title: "", branch: "CSE", semester: 1, subject: "", year: new Date().getFullYear().toString() });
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
                    <h2 className="text-3xl font-bold tracking-tight">University Papers</h2>
                    <p className="text-muted-foreground">
                        Access previous year university question papers.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                        <DialogTrigger asChild>
                            <Button>
                                <Plus className="mr-2 h-4 w-4" /> Upload Paper
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[425px]">
                            <form onSubmit={handleUpload}>
                                <DialogHeader>
                                    <DialogTitle>Upload University Paper</DialogTitle>
                                    <DialogDescription>
                                        Share verified university papers.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="grid gap-4 py-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="title">Title</Label>
                                        <Input
                                            id="title"
                                            value={formData.title}
                                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                            placeholder="e.g. End Sem 2023"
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
                                        <div className="grid grid-cols-2 gap-4">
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
                                            <div className="grid gap-2">
                                                <Label htmlFor="year">Year</Label>
                                                <Input
                                                    id="year"
                                                    type="number"
                                                    placeholder="e.g. 2024"
                                                    value={formData.year}
                                                    onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                                                    required
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="subject">Subject</Label>
                                        <Input
                                            id="subject"
                                            value={formData.subject}
                                            onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                                            placeholder="e.g. Operating Systems"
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
                <div className="w-full md:w-[150px]">
                    <select
                        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300"
                        value={selectedBranch}
                        onChange={(e) => {
                            const val = e.target.value;
                            setSelectedBranch(val);
                            fetchNotes(undefined, undefined, val);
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
                <div className="w-full md:w-[150px]">
                    <select
                        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300"
                        value={selectedYear}
                        onChange={(e) => {
                            const val = e.target.value;
                            setSelectedYear(val);
                            fetchNotes(undefined, val);
                        }}
                    >
                        <option value="ALL">All Years</option>
                        {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                            <option key={y} value={y}>{y}</option>
                        ))}
                    </select>
                </div>
                <div className="w-full md:w-[150px]">
                    <select
                        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:focus-visible:ring-slate-300"
                        value={selectedSemester}
                        onChange={(e) => {
                            const val = e.target.value === "ALL" ? "ALL" : parseInt(e.target.value);
                            setSelectedSemester(val);
                            fetchNotes(val);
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
                    <p className="text-sm text-muted-foreground">No papers found.</p>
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
                            <CardFooter>
                                {note.file_url === "LOCKED" ? (
                                    <Button variant="secondary" className="w-full bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-100" asChild>
                                        <a href="/dashboard/subscription">
                                            <Book className="mr-2 h-4 w-4" /> Unlock Premium
                                        </a>
                                    </Button>
                                ) : (
                                    <div className="flex flex-wrap gap-2 w-full">
                                        <Button
                                            variant="secondary"
                                            className="flex-1"
                                            onClick={() => setViewingNote(note)}
                                        >
                                            <Eye className="mr-2 h-4 w-4" /> View
                                        </Button>
                                        <Button
                                            variant="outline"
                                            className="flex-1"
                                            onClick={() => {
                                                const shareUrl = `${window.location.origin}/dashboard/university-papers?id=${note.id}`;
                                                navigator.clipboard.writeText(shareUrl);
                                                alert("Link copied to clipboard!");
                                            }}
                                        >
                                            <Share2 className="mr-2 h-4 w-4" /> Share
                                        </Button>
                                        {isGuest || !user ? (
                                            <Button
                                                variant={note.is_premium ? "default" : "secondary"}
                                                className="flex-1"
                                                onClick={() => setShowLoginDialog(true)}
                                            >
                                                <Download className="mr-2 h-4 w-4" /> Download
                                            </Button>
                                        ) : (
                                            <Button
                                                variant={note.is_premium ? "default" : "secondary"}
                                                className="flex-1"
                                                asChild
                                            >
                                                <a href={note.file_url} download target="_blank" rel="noopener noreferrer">
                                                    <Download className="mr-2 h-4 w-4" /> Download
                                                </a>
                                            </Button>
                                        )}
                                    </div>
                                )}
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
                        const url = new URL(window.location.href);
                        url.searchParams.delete('id');
                        window.history.pushState({}, '', url);
                    }}
                    title={viewingNote.title}
                    fileUrl={viewingNote.file_url}
                    isPremium={viewingNote.is_premium}
                    shareUrl={typeof window !== "undefined" ? `${window.location.origin}/dashboard/university-papers?id=${viewingNote.id}` : undefined}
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
