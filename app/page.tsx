"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { LoginForm } from "@/components/auth/login-form"
import { useAuth } from "@/contexts/AuthContext"

export default function HomePage() {
  const { user, loginWithCredentials } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (user) {
      router.push("/dashboard")
    }
  }, [user, router])

  if (user) {
    return null
  }

  const handleLogin = async (email: string, password: string) => {
    await loginWithCredentials(email, password)
  }

  return <LoginForm onLogin={handleLogin} />
}
