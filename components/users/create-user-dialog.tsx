"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertCircle, Eye, EyeOff, Loader2, RefreshCw } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

interface CreateUserDialogProps {
    onUserCreated: () => void
}

export function CreateUserDialog({ onUserCreated }: CreateUserDialogProps) {
    const [open, setOpen] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")
    const [showPassword, setShowPassword] = useState(false)
    const { toast } = useToast()

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        password: "",
        role: "receptionist" as "doctor" | "receptionist",
    })

    const generatePassword = () => {
        const length = 12
        const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*"
        let password = ""

        // Ensure at least one of each required character type
        password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)]
        password += "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]
        password += "0123456789"[Math.floor(Math.random() * 10)]

        // Fill the rest randomly
        for (let i = password.length; i < length; i++) {
            password += charset[Math.floor(Math.random() * charset.length)]
        }

        // Shuffle the password
        password = password.split("").sort(() => Math.random() - 0.5).join("")

        setFormData({ ...formData, password })
        setShowPassword(true)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError("")
        if (!formData.name.trim() || !formData.email.trim() || !formData.password) {
            setError("Name, email, and password are required.")
            return
        }
        setLoading(true)

        try {
            const response = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData),
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.error || "Failed to create user")
            }

            const createdRole = data?.user?.role || formData.role

            toast({
                title: "User created successfully",
                description: `${formData.name} has been added as ${String(createdRole).toUpperCase()}.`,
            })

            // Reset form
            setFormData({
                name: "",
                email: "",
                password: "",
                role: "receptionist",
            })
            setOpen(false)
            onUserCreated()
        } catch (err: any) {
            setError(err.message || "Failed to create user")
        } finally {
            setLoading(false)
        }
    }

    const getPasswordStrength = (password: string) => {
        if (!password) return { strength: 0, label: "", color: "" }

        let strength = 0
        if (password.length >= 8) strength++
        if (password.length >= 12) strength++
        if (/[a-z]/.test(password)) strength++
        if (/[A-Z]/.test(password)) strength++
        if (/[0-9]/.test(password)) strength++
        if (/[^a-zA-Z0-9]/.test(password)) strength++

        if (strength <= 2) return { strength, label: "Weak", color: "bg-red-500" }
        if (strength <= 4) return { strength, label: "Medium", color: "bg-yellow-500" }
        return { strength, label: "Strong", color: "bg-green-500" }
    }

    const passwordStrength = getPasswordStrength(formData.password)
    const selectedRoleLabel = formData.role === "doctor" ? "Doctor" : "Receptionist"

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button className="w-full sm:w-auto">Create Staff Account</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Create Staff Account</DialogTitle>
                    <DialogDescription>
                        Add a doctor or receptionist account that can sign in from the main staff login screen.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} noValidate>
                    <div className="space-y-4 py-4">
                        {error && (
                            <Alert variant="destructive">
                                <AlertCircle className="h-4 w-4" />
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}

                        <div className="space-y-2">
                            <Label htmlFor="name">Full Name</Label>
                            <Input
                                id="name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                placeholder="Dr. John Smith"
                                autoComplete="name"
                                disabled={loading}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                value={formData.email}
                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                placeholder="john.smith@clinic.com"
                                autoComplete="email"
                                disabled={loading}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="role">Role</Label>
                            <RadioGroup
                                value={formData.role}
                                onValueChange={(value) => setFormData({ ...formData, role: value as "doctor" | "receptionist" })}
                                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                            >
                                <label
                                    htmlFor="role-doctor"
                                    className={`cursor-pointer rounded-lg border p-3 transition-colors ${formData.role === "doctor"
                                        ? "border-blue-500 bg-blue-500/10"
                                        : "border-border bg-card/50"
                                        }`}
                                >
                                    <div className="flex items-start gap-2">
                                        <RadioGroupItem id="role-doctor" value="doctor" />
                                        <div>
                                            <p className="font-medium">Doctor</p>
                                            <p className="text-xs text-muted-foreground">Consultation, diagnosis, prescription</p>
                                        </div>
                                    </div>
                                </label>
                                <label
                                    htmlFor="role-receptionist"
                                    className={`cursor-pointer rounded-lg border p-3 transition-colors ${formData.role === "receptionist"
                                        ? "border-emerald-500 bg-emerald-500/10"
                                        : "border-border bg-card/50"
                                        }`}
                                >
                                    <div className="flex items-start gap-2">
                                        <RadioGroupItem id="role-receptionist" value="receptionist" />
                                        <div>
                                            <p className="font-medium">Receptionist</p>
                                            <p className="text-xs text-muted-foreground">Registration, queue handoff, billing</p>
                                        </div>
                                    </div>
                                </label>
                            </RadioGroup>
                            <p className="text-xs text-muted-foreground">
                                Role controls dashboard access. Doctor credentials open doctor workflow; receptionist credentials open front-desk workflow.
                            </p>
                            <p className="text-xs font-medium text-foreground">
                                Creating account as: {selectedRoleLabel}
                            </p>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="password">Password</Label>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={generatePassword}
                                    disabled={loading}
                                >
                                    <RefreshCw className="h-4 w-4 mr-2" />
                                    Generate
                                </Button>
                            </div>
                            <div className="relative">
                                <Input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    value={formData.password}
                                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                    placeholder="Enter strong password"
                                    autoComplete="new-password"
                                    disabled={loading}
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="absolute right-0 top-0 h-full px-3"
                                    onClick={() => setShowPassword(!showPassword)}
                                    disabled={loading}
                                >
                                    {showPassword ? (
                                        <EyeOff className="h-4 w-4" />
                                    ) : (
                                        <Eye className="h-4 w-4" />
                                    )}
                                </Button>
                            </div>
                            {formData.password && (
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full ${passwordStrength.color} transition-all`}
                                                style={{ width: `${(passwordStrength.strength / 6) * 100}%` }}
                                            />
                                        </div>
                                        <span className="text-xs text-muted-foreground">
                                            {passwordStrength.label}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        Password must contain: uppercase, lowercase, number (8+ chars)
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setOpen(false)}
                            disabled={loading}
                        >
                            Cancel
                        </Button>
                        <Button type="submit" disabled={loading}>
                            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            {loading ? "Creating..." : `Create ${selectedRoleLabel}`}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
