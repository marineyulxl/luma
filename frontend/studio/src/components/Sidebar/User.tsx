import { Link as RouterLink } from "@tanstack/react-router"
import {
  ChevronsUpDown,
  Import,
  LogOut,
  Settings,
  Trash2,
  Users,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import type { UserPublic } from "@/client"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { getInitials } from "@/utils"

interface UserInfoProps {
  fullName?: string
  email?: string
}

function UserInfo({ fullName, email }: UserInfoProps) {
  return (
    <div className="flex items-center gap-2.5 w-full min-w-0">
      <Avatar className="size-7">
        <AvatarFallback className="bg-neutral-600 text-white">
          {getInitials(fullName || email || "User")}
        </AvatarFallback>
      </Avatar>
      <div className="flex flex-col items-start min-w-0">
        <p className="text-sm font-medium truncate w-full">
          {fullName || email}
        </p>
        {fullName && (
          <p className="text-xs text-muted-foreground truncate w-full">
            {email}
          </p>
        )}
      </div>
    </div>
  )
}

type SidebarUser = Pick<
  UserPublic,
  "full_name" | "username" | "email" | "is_superuser"
>

export function User({
  user,
  openSettings,
  openImport,
}: {
  openSettings: () => void
  openImport: () => void
  user: SidebarUser | null | undefined
}) {
  const { t } = useTranslation()
  const { logout } = useAuth()
  const { isMobile, setOpenMobile } = useSidebar()

  if (!user) return null

  const handleMenuClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }
  const handleLogout = async () => {
    await logout()
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="h-10 px-1 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              aria-label={
                user.full_name ||
                user.username ||
                user.email ||
                t("account.settings")
              }
              data-testid="user-menu"
            >
              <UserInfo
                fullName={user.full_name ?? undefined}
                email={user.username ?? user.email ?? ""}
              />
              <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 p-1.5 [&_[role=menuitem]]:min-h-9"
            side="top"
            align="start"
            sideOffset={8}
          >
            <DropdownMenuLabel className="p-2 font-normal">
              <UserInfo
                fullName={user.full_name ?? undefined}
                email={user.username ?? user.email ?? ""}
              />
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                handleMenuClick()
                openSettings()
              }}
            >
              <Settings />
              {t("nav.settings")}
              <kbd
                aria-hidden
                className="ms-auto text-xs text-muted-foreground"
              >
                {/Mac/.test(navigator.platform) ? "⌘," : "Ctrl+,"}
              </kbd>
            </DropdownMenuItem>
            {user.is_superuser && (
              <DropdownMenuItem asChild>
                <RouterLink to="/admin" onClick={handleMenuClick}>
                  <Users />
                  {t("nav.accounts")}
                </RouterLink>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                handleMenuClick()
                openImport()
              }}
            >
              <Import />
              {t("library.import")}
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <RouterLink to="/trash" onClick={handleMenuClick}>
                <Trash2 />
                {t("nav.trash")}
              </RouterLink>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout}>
              <LogOut />
              {t("account.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
