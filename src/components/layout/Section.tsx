import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type SectionSpacing = "default" | "compact" | "flush-top" | "flush-bottom";
type SectionWidth = "default" | "narrow";

const SECTION_SPACING: Record<SectionSpacing, string> = {
  default: "py-16 sm:py-20",
  compact: "py-10 sm:py-12",
  "flush-top": "pt-0 pb-16 sm:pb-20",
  "flush-bottom": "pt-16 pb-0 sm:pt-20 sm:pb-0",
};

const SECTION_WIDTH: Record<SectionWidth, string> = {
  default: "max-w-7xl",
  narrow: "max-w-4xl",
};

type PageShellProps = {
  className?: string;
  children: ReactNode;
};

type SectionProps = {
  id?: string;
  spacing?: SectionSpacing;
  width?: SectionWidth;
  className?: string;
  children: ReactNode;
};

type SectionHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  action?: ReactNode;
  className?: string;
  as?: "h1" | "h2";
};

type PageHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  spacing?: SectionSpacing;
  width?: SectionWidth;
  className?: string;
  children?: ReactNode;
};

type SectionGroupProps = {
  label?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function PageShell({ className, children }: PageShellProps) {
  return (
    <div className={cn("flex min-h-screen flex-col bg-work-ground", className)}>
      {children}
    </div>
  );
}

export function Section({
  id,
  spacing = "default",
  width = "default",
  className,
  children,
}: SectionProps) {
  return (
    <section id={id} className={cn("bg-work-ground", SECTION_SPACING[spacing], className)}>
      <div className={cn("mx-auto w-full px-6 sm:px-8 lg:px-12", SECTION_WIDTH[width])}>
        {children}
      </div>
    </section>
  );
}

export function SectionHeader({
  title,
  subtitle,
  eyebrow,
  action,
  className,
  as = "h2",
}: SectionHeaderProps) {
  const Heading = as;
  const headingBlock = (
    <div className={cn(as === "h1" ? "space-y-6" : "space-y-3", !action && className)}>
      {eyebrow ? (
        <p className="text-2xs font-bold uppercase tracking-wider text-primary-ink">{eyebrow}</p>
      ) : null}
      <Heading
        className={
          as === "h1"
            ? "font-heading text-3xl font-bold leading-[1.15] tracking-tight text-foreground sm:text-5xl lg:text-6xl"
            : "font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl"
        }
      >
        {title}
      </Heading>
      {subtitle ? (
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          {subtitle}
        </p>
      ) : null}
    </div>
  );

  if (!action) return headingBlock;

  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-4 sm:flex-row sm:items-end",
        className
      )}
    >
      {headingBlock}
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
  spacing = "flush-bottom",
  width = "default",
  className,
  children,
}: PageHeaderProps) {
  return (
    <Section spacing={spacing} width={width} className={className}>
      <div className="space-y-6">
        <SectionHeader as="h1" title={title} subtitle={subtitle} action={action} />
        {children}
      </div>
    </Section>
  );
}

export function SectionGroup({ label, className, children }: SectionGroupProps) {
  return (
    <div className={cn("space-y-4", className)}>
      {label ? (
        <p className="text-2xs font-bold uppercase tracking-wider text-primary-ink">{label}</p>
      ) : null}
      {children}
    </div>
  );
}
