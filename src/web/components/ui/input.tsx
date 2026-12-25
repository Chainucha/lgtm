import * as React from "react"
import { cn } from "@/lib/cn.ts"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full pointer-coarse:h-11 min-w-0 rounded-md border border-input bg-input/30 px-3 py-1 text-body transition-colors duration-(--fade) outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-label file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
