'use client'

// GlassSelect — a select whose list is one body of liquid glass with its trigger: it swells out
// of the whole button, holds on by a neck that thins and snaps, and closes by the same motion
// played backwards (GlassPopup, `glass-popup.tsx`).
//
//   <GlassSelect label="Role" placeholder="Pick a role" options={[{ value: 'admin', label: 'Admin' }]} />
//
// UI SDK owns the behaviour (keyboard, typeahead, focus, the top layer, positioning, ARIA); the
// kit's engine owns the material. Needs @ui-sdk/core and @ui-sdk/react.
// Without WebGL2 it is a plain frosted list.
// MIT — https://github.com/bilalgursen/liquid-glass

import { Select, SelectContent, SelectItem, SelectLabel, SelectList, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import type { CSSProperties, ReactNode } from 'react'

import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from './glass-popup'

export type GlassSelectOption = { value: string; label: ReactNode; textValue?: string; disabled?: boolean }

export type GlassSelectProps = {
    label: ReactNode
    options: GlassSelectOption[]
    value?: string | null
    defaultValue?: string | null
    onValueChange?: (value: string | null) => void
    placeholder?: string
    disabled?: boolean
    name?: string
    className?: string
    compact?: boolean
    icon?: ReactNode
    triggerValue?: ReactNode
    /** How much tint covers the glass on the trigger, from 0 to 1. */
    tint?: number
    /** How much tint covers the glass on the list, from 0 to 1. */
    panelTint?: number
    /** Opening speed multiplier. 1 is the standard pace. */
    openingSpeed?: number
}

export function GlassSelect({ label, options, value, defaultValue, onValueChange, placeholder, disabled, name, className = '', compact = false, icon, triggerValue, tint, panelTint, openingSpeed = 1 }: GlassSelectProps) {
    const hasCustomValue = triggerValue != null
    const speed = Number.isFinite(openingSpeed) ? Math.min(3, Math.max(0.5, openingSpeed)) : 1
    const popup = useGlassPopup({ matchWidth: !hasCustomValue, panelTint, openingSpeed: speed })
    const controlled = value !== undefined ? { value } : {}
    const initial = defaultValue !== undefined ? { defaultValue } : {}

    return (
        <Select
            {...controlled}
            {...initial}
            items={options.map(({ value, label, textValue, disabled }) => ({
                value,
                label: textValue ?? (typeof label === 'string' ? label : value),
                disabled,
            }))}
            onValueChange={(next: unknown) => onValueChange?.((next as string | null) ?? null)}
            placeholder={placeholder}
            disabled={disabled}
            modal={compact ? false : undefined}
            name={name}
        >
            <div className={`flex flex-col ${compact ? (hasCustomValue ? "w-14 shrink-0" : "w-32 shrink-0") : "w-64 gap-2"} ${className}`}>
                <SelectLabel className={compact ? "sr-only" : "text-sm font-medium text-neutral-900 dark:text-white"}>{label}</SelectLabel>
                <SelectTrigger
                    data-glass-host=""
                    style={tint === undefined ? undefined : { '--glass-select-tint': `${Math.min(1, Math.max(0, tint)) * 100}%` } as CSSProperties}
                    className={`flex w-full cursor-pointer items-center justify-between border border-black/10 font-medium text-neutral-900 outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900 ${tint === undefined ? "bg-white/60 dark:bg-white/10" : "bg-white/(--glass-select-tint) dark:bg-black/(--glass-select-tint)"} ${compact ? "h-9 gap-1 rounded-xl px-2 text-xs" : "h-12 rounded-full pr-4 pl-5 text-[15px]"}`}
                >
                    <GlassPopupAnchor popup={popup} tint={tint} />
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                        {icon}
                        {triggerValue}
                        <SelectValue className={hasCustomValue ? 'sr-only' : 'truncate'} />
                    </span>
                    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 opacity-60">
                        <path d="m6 9 6 6 6-6" />
                    </svg>
                </SelectTrigger>
            </div>
            <SelectContent
                data-glass-popup=""
                data-glass-skip=""
                side={compact ? "top" : undefined}
                sideOffset={compact ? 8 : 12}
                style={{ '--glass-panel-tint': panelTint, '--glass-opening-speed': speed } as CSSProperties}
                className={`text-neutral-900 outline-none data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900 ${compact ? "rounded-lg p-1 text-xs" : "rounded-lg p-1.5 text-[15px]"} ${hasCustomValue ? "min-w-32" : ""}`}
            >
                <GlassPopupSurface popup={popup} />
                <SelectList className={`max-h-72 p-1 overflow-y-auto outline-none ${compact ? "rounded-md" : "rounded-[18px]"}`}>
                    {options.map((o, i) => (
                        <SelectItem
                            key={o.value}
                            value={o.value}
                            disabled={o.disabled}
                            style={{ '--glass-i': i } as CSSProperties}
                            className={`relative flex cursor-pointer items-center font-medium outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-black/8 data-[selected]:font-semibold dark:data-[highlighted]:bg-white/12 ${compact ? "h-8 rounded-lg px-2" : "h-10 rounded-2xl px-3.5"}`}
                        >
                            {o.label}
                        </SelectItem>
                    ))}
                </SelectList>
            </SelectContent>
        </Select>
    )
}

export default GlassSelect
