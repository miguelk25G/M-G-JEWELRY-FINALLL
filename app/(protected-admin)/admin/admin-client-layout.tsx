"use client"

import React, { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/brand/logo"
import {
  LayoutDashboard,
  Package,
  Users,
  ShoppingCart,
  Settings,
  MessageSquare,
  Menu,
  X,
  LogOut,
  ChevronRight,
  Tag,
  FolderOpen,
  Layers,
  Sparkles,
  Award,
} from "lucide-react"

export default function AdminClientLayout({
  children,
  newWhiteGloveCount = 0,
}: {
  children: React.ReactNode
  newWhiteGloveCount?: number
}) {
  const pathname = usePathname()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const sidebarItems = [
    { href: "/admin", icon: LayoutDashboard, label: "Dashboard" },
    { href: "/admin/products", icon: Package, label: "Products" },
    { href: "/admin/best-sellers", icon: Award, label: "Best Sellers & Picks" },
    { href: "/admin/categories", icon: FolderOpen, label: "Categories" },
    { href: "/admin/collections", icon: Layers, label: "Collections" },
    { href: "/admin/orders", icon: ShoppingCart, label: "Orders" },
    {
      href: "/admin/white-glove",
      icon: Sparkles,
      label: "White-Glove Requests",
      badgeCount: newWhiteGloveCount,
    },
    { href: "/admin/customers", icon: Users, label: "Customers" },
    { href: "/admin/messages", icon: MessageSquare, label: "Messages" },
    { href: "/admin/promotions", icon: Tag, label: "Promotions" },
    { href: "/admin/settings", icon: Settings, label: "Settings" },
  ]

  return (
    <div className="min-h-screen bg-background">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed top-0 left-0 z-50 h-full w-64 bg-card border-r border-border transform transition-transform duration-200 lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="h-16 flex items-center justify-between px-4 border-b border-border">
            <Link href="/admin">
              <Logo size="sm" />
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setSidebarOpen(false)}
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 overflow-y-auto py-4 px-3">
            <ul className="space-y-1">
              {sidebarItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/admin" && pathname.startsWith(item.href))
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                      onClick={() => setSidebarOpen(false)}
                    >
                      <item.icon className="h-5 w-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                      {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                        <Badge
                          variant={isActive ? "secondary" : "default"}
                          className={cn(
                            "ml-auto h-5 min-w-5 px-1.5 text-[11px] font-semibold flex items-center justify-center rounded-full",
                            isActive
                              ? "bg-background text-foreground"
                              : "bg-primary text-primary-foreground"
                          )}
                        >
                          {item.badgeCount}
                        </Badge>
                      )}
                      {isActive && (!item.badgeCount || item.badgeCount <= 0) && (
                        <ChevronRight className="h-4 w-4 ml-auto shrink-0" />
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          {/* Footer */}
          <div className="p-3 border-t border-border">
            <Link
              href="/"
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <LogOut className="h-5 w-5" />
              Back to Store
            </Link>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:pl-64">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-16 bg-background/80 backdrop-blur border-b border-border">
          <div className="flex items-center justify-between h-full px-4">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-4 ml-auto">
              {newWhiteGloveCount > 0 && (
                <Link
                  href="/admin/white-glove"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-3 py-1 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  <span>{newWhiteGloveCount} New White-Glove</span>
                </Link>
              )}
              <div className="text-sm">
                <span className="text-muted-foreground">Welcome,</span>{" "}
                <span className="font-medium">Admin</span>
              </div>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  )
}
