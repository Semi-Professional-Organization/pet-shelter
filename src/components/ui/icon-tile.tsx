import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const iconTileVariants = cva("inline-flex shrink-0 items-center justify-center", {
  variants: {
    variant: {
      brand: "bg-primary-panel text-primary-ink",
      subtle: "bg-muted text-foreground",
      primary: "bg-primary text-primary-foreground",
    },
    size: {
      sm: "size-8 rounded-sm [&_svg]:size-4",
      default: "size-10 rounded-md [&_svg]:size-5",
      lg: "size-12 rounded-lg [&_svg]:size-6",
    },
  },
  defaultVariants: {
    variant: "brand",
    size: "default",
  },
})

function IconTile({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof iconTileVariants>) {
  return (
    <div
      data-slot="icon-tile"
      className={cn(iconTileVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { IconTile, iconTileVariants }
