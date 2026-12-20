import type { ReactNode } from "react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function AccountLayout({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <main className="account-window">
      <Card className="account-panel">
        <CardHeader className="justify-items-center text-center">
          <img
            src="/assets/images/luma-logo.png"
            alt=""
            width={56}
            height={56}
            className="mb-3 rounded-2xl shadow-md"
          />
          <CardTitle className="text-[23px] tracking-tight">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  )
}
