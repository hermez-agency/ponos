import type * as React from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "./cn.ts"

const variants = {
  variant: {
    // En sombre, même traitement que le bouton principal : voile dense, liseré plein, texte clair.
    default:
      "bg-primary text-primary-foreground dark:border-primary dark:bg-primary/45 dark:text-[color-mix(in_oklab,var(--primary)_25%,white)] [a]:hover:bg-primary/80 dark:[a]:hover:bg-primary/55",
    secondary:
      "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
    destructive:
      "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/15",
    outline:
      "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
    ghost: "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
    link: "text-primary underline-offset-4 hover:underline",
    success: "border-transparent bg-success text-success-foreground [a&]:hover:bg-success/90",
    info: "border-transparent bg-info text-info-foreground [a&]:hover:bg-info/90",
    glory: "border-transparent bg-glory text-glory-foreground [a&]:hover:bg-glory/90",
    warning:
      "border-transparent bg-warning/10 text-warning [a&]:hover:bg-warning/15",
  },
  size: {
    default: "h-5 gap-1 px-2 py-0.5 text-xs [&>svg]:size-3!",
    sm: "h-4 gap-0.5 px-1.5 text-[10px] [&>svg]:size-2.5!",
    lg: "h-6 gap-1.5 px-2.5 text-sm [&>svg]:size-3.5!",
  },
}

const badgeVariants: ReturnType<typeof cva<typeof variants>> = cva(
  "group/badge inline-flex w-fit shrink-0 items-center justify-center overflow-hidden rounded-md border border-transparent font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none",
  {
    variants,
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  size = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>): React.ReactElement {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, size }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
      size,
    },
  })
}

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

export { Badge, badgeVariants }
