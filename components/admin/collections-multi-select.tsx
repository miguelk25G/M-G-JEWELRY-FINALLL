"use client"

import { useMemo, useState } from "react"
import { Check, Layers, Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

export interface SelectableCollectionOption {
  id: string
  name: string
  nameEs?: string
  subtitle?: string
  slug: string
  primaryColor?: string | null
  isActive: boolean
}

interface CollectionsMultiSelectProps {
  collections: SelectableCollectionOption[]
  selectedIds: string[]
  onChange: (nextIds: string[]) => void
  placeholder?: string
}

export function CollectionsMultiSelect({
  collections,
  selectedIds,
  onChange,
  placeholder = "Search collections (e.g. RAÍCES)...",
}: CollectionsMultiSelectProps) {
  const [query, setQuery] = useState("")

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const selectedCollections = useMemo(
    () => collections.filter((c) => selectedSet.has(c.id)),
    [collections, selectedSet]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return collections
    return collections.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.nameEs || "").toLowerCase().includes(q) ||
        (c.subtitle || "").toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q)
    )
  }, [collections, query])

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-card/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Layers className="h-3.5 w-3.5" />
          <span>
            Independent of product category — assign this piece to one or more collections without duplicating it.
          </span>
        </div>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs text-muted-foreground underline hover:text-foreground shrink-0"
          >
            Clear ({selectedIds.length})
          </button>
        )}
      </div>

      {/* Selected Chips */}
      {selectedCollections.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCollections.map((col) => (
            <Badge
              key={col.id}
              variant="secondary"
              className="gap-1.5 pl-2 pr-1.5 py-1 text-xs border border-border"
            >
              {col.primaryColor && (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: col.primaryColor }}
                />
              )}
              <span>{col.name}</span>
              {!col.isActive && (
                <span className="text-[10px] text-muted-foreground">(Inactive)</span>
              )}
              <button
                type="button"
                onClick={() => toggle(col.id)}
                className="ml-0.5 rounded-full hover:text-red-400"
                aria-label={`Remove ${col.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="h-9 pl-8 text-sm"
        />
      </div>

      {/* Options List */}
      <div className="max-h-40 overflow-y-auto rounded-md border border-border/70 divide-y divide-border/50 bg-background">
        {collections.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground text-center">
            No collections available yet. Create one in Admin → Collections.
          </p>
        ) : filtered.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground text-center">
            No collections match "{query}".
          </p>
        ) : (
          filtered.map((col) => {
            const checked = selectedSet.has(col.id)
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => toggle(col.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                  checked ? "bg-foreground/10" : "hover:bg-muted/50"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? "border-foreground bg-foreground text-background"
                        : "border-muted-foreground/50"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  {col.primaryColor && (
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/20"
                      style={{ backgroundColor: col.primaryColor }}
                    />
                  )}
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">{col.name}</span>
                    {col.subtitle && (
                      <span className="ml-1.5 text-muted-foreground">• {col.subtitle}</span>
                    )}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                  {col.isActive ? `/${col.slug}` : "Inactive"}
                </span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
