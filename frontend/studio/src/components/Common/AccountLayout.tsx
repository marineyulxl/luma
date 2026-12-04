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
    <main className="flex min-h-svh w-full items-center justify-center bg-slate-50 px-6 py-10 text-slate-950 dark:bg-slate-950 dark:text-slate-50">
      <div className="w-full max-w-sm [--primary:var(--color-slate-900)] [--primary-foreground:white] [--ring:var(--color-slate-400)] dark:[--primary:var(--color-slate-100)] dark:[--primary-foreground:var(--color-slate-950)]">
        <div className="mb-6 flex items-center justify-center gap-2 text-sm font-semibold tracking-widest text-slate-600 dark:text-slate-300">
          <img
            src="/assets/images/luma-logo.png"
            alt=""
            width={36}
            height={36}
            className="rounded-lg"
          />
          灵脑 · Luma
        </div>
        <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="text-xl">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </main>
  )
}
