'use client'

// GlassTabs — a segmented control whose selection slides as a liquid glass lens.
//
//   const [view, setView] = useState('week')
//   <GlassTabs
//     aria-label="Range"
//     value={view}
//     onValueChange={setView}
//     options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]}
//   />
//
// Behaviour comes from UI SDK's segmented control: a radiogroup with one tab stop, arrow
// keys that move the selection, and a hidden radio per option so `name` submits with a
// form. Needs @ui-sdk/core and @ui-sdk/react. Colours come from the classes below:
// change `highlightClassName` to recolour the lens. COPY VERBATIM. MIT.

import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { Fragment, type HTMLAttributes, type ReactElement, type ReactNode } from 'react'

import { GlassLens } from './glass-lens'

export type GlassTabOption<T extends string> = { value: T; label: ReactNode; icon?: ReactNode; accessory?: ReactNode; 'aria-label'?: string }

export type GlassTabsProps<T extends string> = {
    options: readonly GlassTabOption<T>[]
    value: T | null
    onValueChange: (value: T) => void
    'aria-label': string
    /** Submits the selected value under this name with the form around it. */
    name?: string
    size?: 'sm' | 'md' | 'lg'
    orientation?: 'horizontal' | 'vertical'
    children?: ReactNode
    renderRow?: (row: ReactElement, value: T) => ReactElement
    /** Classes of the selected (resting) pill; its background colour is the lens colour. */
    highlightClassName?: string
    className?: string
} & Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'defaultValue' | 'onChange' | 'onSelect'>

const sizes = {
    sm: 'h-7 px-3 text-xs gap-1.5 [&_svg]:size-3.5',
    md: 'h-8 px-3.5 text-[13px] gap-1.5 [&_svg]:size-4',
    lg: 'h-10 px-4 text-sm gap-2 [&_svg]:size-4',
}

export function GlassTabs<T extends string>({
    options,
    value,
    onValueChange,
    name,
    size = 'md',
    orientation = 'horizontal',
    children,
    renderRow,
    highlightClassName = 'bg-white dark:bg-neutral-700',
    className = '',
    ...rootProps
}: GlassTabsProps<T>) {
    const vertical = orientation === 'vertical'
    return (
        <SegmentedControl<T>
            {...rootProps}
            value={value}
            onValueChange={(next) => {
                if (next !== null) onValueChange(next)
            }}
            name={name}
            orientation={orientation}
            data-glass-host=""
            className={`relative isolate ${vertical ? 'flex flex-col items-stretch gap-1 p-2' : 'inline-flex items-center gap-1 rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.08]'} ${className}`}
        >
            <GlassLens value={value} scrollable={vertical} />
            {options.map((o) => {
                const selected = o.value === value
                const control = (
                    <SegmentedControlItem
                        key={o.value}
                        value={o.value}
                        aria-label={o['aria-label']}
                        aria-current={vertical && selected ? 'true' : undefined}
                        className={vertical
                            ? `relative isolate flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl py-2.5 pl-2.5 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--brand)] ${o.accessory ? 'pr-[var(--glass-tabs-accessory,2.25rem)]' : 'pr-2.5'}`
                            : `relative inline-flex cursor-pointer items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors duration-200 outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] [&_svg]:shrink-0 ${sizes[size]} ${selected
                                ? 'text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400'
                                : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                            }`}
                    >
                        {selected && (
                            <span
                                aria-hidden
                                data-glass-highlight=""
                                className={`pointer-events-none absolute inset-0 ${vertical ? '-z-10 rounded-xl' : 'rounded-full'} [[data-glass-moving]_&]:opacity-0 ${highlightClassName}`}
                            />
                        )}
                        {o.icon && <span className="relative z-20 flex">{o.icon}</span>}
                        {o.label !== undefined && o.label !== null && o.label !== '' && (vertical ? o.label : <span className="relative z-20">{o.label}</span>)}
                    </SegmentedControlItem>
                )
                if (!vertical) return control
                const row = (
                    <div className={`group relative shrink-0 rounded-xl ${selected ? '' : 'hover:bg-[var(--brand-soft)]'}`}>
                        {control}
                        {o.accessory && <div className="absolute inset-y-0 right-1.5 z-20 flex items-center">{o.accessory}</div>}
                    </div>
                )
                return <Fragment key={o.value}>{renderRow ? renderRow(row, o.value) : row}</Fragment>
            })}
            {children}
        </SegmentedControl>
    )
}

export default GlassTabs
