import * as React from "react"

import { fieldClass } from "@/components/ui/field"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldClass,
        "flex field-sizing-content min-h-20 resize-none py-2.5 leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
