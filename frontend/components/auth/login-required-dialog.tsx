"use client";

import Link from "next/link";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LogIn, UserPlus } from "lucide-react";

interface LoginRequiredDialogProps {
    isOpen: boolean;
    onClose: () => void;
    action?: "download" | "premium";
}

export function LoginRequiredDialog({
    isOpen,
    onClose,
    action = "download",
}: LoginRequiredDialogProps) {
    const description =
        action === "premium"
            ? "Please sign in to your ExamBuddy account to purchase a premium plan."
            : "Please sign in to your ExamBuddy account to download notes and study materials.";

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-[400px]">
                <DialogHeader>
                    <DialogTitle>Login Required</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
                    <Button variant="outline" asChild className="w-full sm:w-auto">
                        <Link href="/register" onClick={onClose}>
                            <UserPlus className="mr-2 h-4 w-4" />
                            Register
                        </Link>
                    </Button>
                    <Button asChild className="w-full sm:w-auto">
                        <Link href="/login" onClick={onClose}>
                            <LogIn className="mr-2 h-4 w-4" />
                            Sign In
                        </Link>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
