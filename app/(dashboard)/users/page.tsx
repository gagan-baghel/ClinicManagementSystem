"use client"

import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Users, UserPlus } from "lucide-react"
import { PageSkeleton } from "@/components/shared/loading-skeleton"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/contexts/AuthContext"

const CreateUserDialog = dynamic(
    () => import("@/components/users/create-user-dialog").then((mod) => mod.CreateUserDialog),
)

const UserList = dynamic(
    () => import("@/components/users/user-list").then((mod) => mod.UserList),
    {
        loading: () => <PageSkeleton />,
    },
)

interface User {
    id: string
    name: string
    email: string
    role: string
    isActive: boolean
    lastLoginAt: Date | null
    createdAt: Date
}

export default function UsersPage() {
    const { user, isLoading } = useAuth()
    const [users, setUsers] = useState<User[]>([])
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState("all")

    const fetchUsers = async () => {
        try {
            setLoading(true)
            const response = await fetch("/api/users")
            if (response.ok) {
                const data = await response.json()
                setUsers(data.users)
            }
        } catch (error) {
            console.error("Error fetching users:", error)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (user?.role === "admin") {
            fetchUsers()
        }
    }, [user?.role])

    if (isLoading || !user) {
        return (
            <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
            </div>
        )
    }

    if (user.role !== "admin") {
        return null
    }

    const filterUsers = (role?: string, status?: string) => {
        return users.filter((user) => {
            if (role && user.role !== role) return false
            if (status === "active" && !user.isActive) return false
            if (status === "inactive" && user.isActive) return false
            return true
        })
    }

    const allUsers = filterUsers()
    const admins = filterUsers("admin")
    const doctors = filterUsers("doctor")
    const receptionists = filterUsers("receptionist")
    const activeUsers = filterUsers(undefined, "active")
    const inactiveUsers = filterUsers(undefined, "inactive")

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">User Management</h1>
                    <p className="text-muted-foreground">
                        Create and manage the staff accounts that will use the doctor and front-desk login routes.
                    </p>
                </div>
                <CreateUserDialog onUserCreated={fetchUsers} />
            </div>

            <Card className="border-primary/15 bg-primary/5 dark:border-blue-400/30 dark:bg-blue-500/10">
                <CardContent className="p-4 text-sm text-foreground">
                    <p className="font-semibold text-primary dark:text-blue-100">Recommended setup order</p>
                    <p className="mt-2 text-muted-foreground">
                        1. Create the first admin account. 2. Sign in as admin. 3. Create doctor and receptionist accounts here. 4. Staff then sign in from the main login screen using those credentials.
                    </p>
                </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Users</CardTitle>
                        <Users className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{allUsers.length}</div>
                        <p className="text-xs text-muted-foreground">
                            {activeUsers.length} active
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Doctors</CardTitle>
                        <UserPlus className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{doctors.length}</div>
                        <p className="text-xs text-muted-foreground">
                            {doctors.filter((d) => d.isActive).length} active
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Receptionists</CardTitle>
                        <UserPlus className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{receptionists.length}</div>
                        <p className="text-xs text-muted-foreground">
                            {receptionists.filter((r) => r.isActive).length} active
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Inactive</CardTitle>
                        <Users className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{inactiveUsers.length}</div>
                        <p className="text-xs text-muted-foreground">
                            Deactivated accounts
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Users</CardTitle>
                    <CardDescription>
                        View and manage all system users
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <Tabs value={activeTab} onValueChange={setActiveTab}>
                        <div className="overflow-x-auto pb-1">
                        <TabsList className="h-auto min-w-max gap-1">
                            <TabsTrigger value="all">All Users</TabsTrigger>
                            <TabsTrigger value="admins">Admins</TabsTrigger>
                            <TabsTrigger value="doctors">Doctors</TabsTrigger>
                            <TabsTrigger value="receptionists">Receptionists</TabsTrigger>
                            <TabsTrigger value="active">Active</TabsTrigger>
                            <TabsTrigger value="inactive">Inactive</TabsTrigger>
                        </TabsList>
                        </div>

                        <div className="mt-4">
                            {loading ? (
                                <div className="space-y-2">
                                    <Skeleton className="h-12 w-full" />
                                    <Skeleton className="h-12 w-full" />
                                    <Skeleton className="h-12 w-full" />
                                </div>
                            ) : (
                                <>
                                    <TabsContent value="all" className="m-0">
                                        <UserList users={allUsers} onUserUpdated={fetchUsers} />
                                    </TabsContent>
                                    <TabsContent value="admins" className="m-0">
                                        <UserList users={admins} onUserUpdated={fetchUsers} />
                                    </TabsContent>
                                    <TabsContent value="doctors" className="m-0">
                                        <UserList users={doctors} onUserUpdated={fetchUsers} />
                                    </TabsContent>
                                    <TabsContent value="receptionists" className="m-0">
                                        <UserList users={receptionists} onUserUpdated={fetchUsers} />
                                    </TabsContent>
                                    <TabsContent value="active" className="m-0">
                                        <UserList users={activeUsers} onUserUpdated={fetchUsers} />
                                    </TabsContent>
                                    <TabsContent value="inactive" className="m-0">
                                        <UserList users={inactiveUsers} onUserUpdated={fetchUsers} />
                                    </TabsContent>
                                </>
                            )}
                        </div>
                    </Tabs>
                </CardContent>
            </Card>
        </div>
    )
}
