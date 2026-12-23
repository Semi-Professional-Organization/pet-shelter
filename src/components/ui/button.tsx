import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-control border border-transparent bg-clip-padding text-center text-xs font-semibold tracking-wide transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out motion-reduce:transition-none select-none shadow-brand-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 sm:whitespace-nowrap [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover shadow-brand-md",
        surface:
          "bg-work-panel text-foreground hover:bg-accent-subtle-strong shadow-brand-xs",
        contrast:
          "bg-foreground text-background hover:bg-foreground/90 shadow-brand-xs",
        outline:
          "border-border bg-card/70 text-foreground hover:bg-accent-subtle hover:text-foreground aria-expanded:bg-accent-subtle aria-expanded:text-foreground dark:bg-muted/80 dark:hover:bg-accent-subtle-strong",
        secondary:
          "bg-secondary text-secondary-foreground border border-border hover:bg-secondary-hover aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-accent-subtle-strong hover:text-foreground aria-expanded:bg-accent-subtle-strong aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary-ink underline underline-offset-4 hover:underline",
      },
      size: {
        default:
          "min-h-10 h-auto py-2 gap-1.5 px-6 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        xs: "min-h-7 h-auto py-1 gap-1 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
        sm: "min-h-9 h-auto py-1.5 gap-1 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        lg: "min-h-11 h-auto py-2.5 gap-1.5 px-8 has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5",
        icon: "size-10 whitespace-nowrap",
        "icon-xs": "size-7 whitespace-nowrap [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-9 whitespace-nowrap",
        "icon-lg": "size-11 whitespace-nowrap",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
