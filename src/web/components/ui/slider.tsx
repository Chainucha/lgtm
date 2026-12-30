import * as React from "react"
import { cn } from "@/lib/cn.ts"
import { Slider as SliderPrimitive } from "radix-ui"

const SIDEWAYS_PX = 8

/** A finger that scrolls the page also lands on the slider, so a touch counts only once it has gone sideways. */
function useSideways() {
  const start = React.useRef<{ x: number; y: number } | null>(null)
  return {
    onPointerDown(event: React.PointerEvent) {
      if (event.pointerType !== "touch") return
      start.current = { x: event.clientX, y: event.clientY }
      event.preventDefault()
    },
    onPointerMove(event: React.PointerEvent) {
      if (event.pointerType !== "touch" || !start.current) return
      const across = Math.abs(event.clientX - start.current.x)
      const along = Math.abs(event.clientY - start.current.y)
      if (across >= SIDEWAYS_PX && across > along) start.current = null
      else event.preventDefault()
    },
  }
}

function Slider({
  className,
  "aria-label": label,
  "aria-valuetext": valueText,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn(
        "relative flex h-9 w-full cursor-pointer items-center select-none data-[disabled]:cursor-default data-[disabled]:opacity-50 pointer-coarse:h-11",
        className
      )}
      style={{ touchAction: "pan-y" }}
      {...useSideways()}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-input/50"
      >
        <SliderPrimitive.Range data-slot="slider-range" className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        aria-label={label}
        aria-valuetext={valueText}
        className="relative block size-4.5 shrink-0 rounded-full border border-primary bg-primary shadow-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
