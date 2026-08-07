"use client"

import { useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { MoreHorizontal, UserCheck, UserX, KeyRound } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { UserStatusBadge } from "./user-status-badge"
import { useToast } from "@/hooks/use-toast"
import { formatDistanceToNow } from "date-fns"
import { useAuth } from "@/contexts/AuthContext"

interface User {
    id: string
    name: string
    email: string
    role: string
    isActive: boolean
    lastLoginAt: Date | null
    createdAt: Date
}

interface UserListProps {
    users: User[]
    onUserUpdated: () => void
}

export function UserList({ users, onUserUpdated }: UserListProps) {
    const [loading, setLoading] = useState<string | null>(null)
    const { toast } = useToast()
    const { user: currentUser } = useAuth()

    // No mail transport is configured, so the admin copies the link and passes
    // it to the staff member directly.
    const issuePasswordReset = async (userId: string, userName: string) => {
        setLoading(userId)
        try {
            const response = await fetch(`/api/users/${userId}/reset-password`, {
                method: "POST",
            })
            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.error || "Failed to create reset link")
            }

            await navigator.clipboard.writeText(data.resetUrl).catch(() => {
                // Clipboard can be blocked; the link is still shown in the toast.
            })

            toast({
                title: `Reset link created for ${userName}`,
                description: `Copied to clipboard. Valid for 1 hour, single use. ${data.resetUrl}`,
            })
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to create reset link",
                variant: "destructive",
            })
        } finally {
            setLoading(null)
        }
    }

    const toggleUserStatus = async (userId: string, currentStatus: boolean) => {
        if (currentUser?.id === userId && currentStatus) {
            toast({
                title: "Cannot deactivate current account",
                description: "Use another admin account to deactivate this user.",
                variant: "destructive",
            })
            return
        }

        setLoading(userId)
        try {
            const response = await fetch(`/api/users/${userId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive: !currentStatus }),
            })

            if (!response.ok) {
                const data = await response.json()
                throw new Error(data.error || "Failed to update user")
            }

            toast({
                title: "User updated",
                description: `User has been ${!currentStatus ? "activated" : "deactivated"}.`,
            })

            onUserUpdated()
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to update user",
                variant: "destructive",
            })
        } finally {
            setLoading(null)
        }
    }

    const changeUserRole = async (userId: string, role: "doctor" | "receptionist") => {
        if (currentUser?.id === userId) {
            toast({
                title: "Cannot change your own role",
                description: "Use another admin account to modify this user.",
                variant: "destructive",
            })
            return
        }

        setLoading(userId)
        try {
            const response = await fetch(`/api/users/${userId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ role }),
            })

            if (!response.ok) {
                const data = await response.json()
                throw new Error(data.error || "Failed to change role")
            }

            toast({
                title: "Role updated",
                description: `User role changed to ${role}.`,
            })

            onUserUpdated()
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to change role",
                variant: "destructive",
            })
        } finally {
            setLoading(null)
        }
    }

    const getRoleBadgeVariant = (role: string) => {
        if (role === "admin") return "destructive"
        if (role === "doctor") return "default"
        return "secondary"
    }

    return (
        <div className="rounded-md border">
            <Table className="min-w-[720px]">
                <TableHeader>
                    <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Last Login</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {users.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={6} className="text-center text-muted-foreground">
                                No users found
                            </TableCell>
                        </TableRow>
                    ) : (
                        users.map((user) => (
                            <TableRow key={user.id}>
                                <TableCell className="font-medium">{user.name}</TableCell>
                                <TableCell className="max-w-[220px] break-words">{user.email}</TableCell>
                                <TableCell>
                                    <Badge variant={getRoleBadgeVariant(user.role)}>
                                        {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
                                    </Badge>
                                </TableCell>
                                <TableCell>
                                    <UserStatusBadge isActive={user.isActive} />
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                    {user.lastLoginAt
                                        ? formatDistanceToNow(new Date(user.lastLoginAt), { addSuffix: true })
                                        : "Never"}
                                </TableCell>
                                <TableCell className="text-right">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                disabled={loading === user.id}
                                            >
                                                <MoreHorizontal className="h-4 w-4" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                            <DropdownMenuSeparator />
                                            {user.role !== "admin" && (
                                                <>
                                                    <DropdownMenuItem
                                                        onClick={() => changeUserRole(user.id, "doctor")}
                                                        disabled={loading === user.id || user.role === "doctor"}
                                                    >
                                                        Set as Doctor
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem
                                                        onClick={() => changeUserRole(user.id, "receptionist")}
                                                        disabled={loading === user.id || user.role === "receptionist"}
                                                    >
                                                        Set as Receptionist
                                                    </DropdownMenuItem>
                                                    <DropdownMenuSeparator />
                                                </>
                                            )}
                                            <DropdownMenuItem
                                                onClick={() => issuePasswordReset(user.id, user.name)}
                                                disabled={loading === user.id || !user.isActive}
                                            >
                                                <KeyRound className="mr-2 h-4 w-4" />
                                                Create password reset link
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                                onClick={() => toggleUserStatus(user.id, user.isActive)}
                                                disabled={loading === user.id}
                                            >
                                                {user.isActive ? (
                                                    <>
                                                        <UserX className="mr-2 h-4 w-4" />
                                                        Deactivate
                                                    </>
                                                ) : (
                                                    <>
                                                        <UserCheck className="mr-2 h-4 w-4" />
                                                        Activate
                                                    </>
                                                )}
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    )
}
