// Stand-ins for the variant helpers shared screens import. Classes are joined, never merged by
// meaning: the class table applies them in order, so the later one wins where two set one thing.

type ClassValue = string | false | null | undefined;

/** Joins class names, dropping the empty ones. */
export function twMerge(...classes: ClassValue[]): string {
  return classes.filter(Boolean).join(" ");
}

export const cn = twMerge;

type VariantTable = Record<string, Record<string, string>>;
type Choice<T extends VariantTable> = { [K in keyof T]?: keyof T[K] | undefined };

interface VariantConfig<T extends VariantTable> {
  base?: string;
  variants?: T;
  defaultVariants?: Choice<T>;
  compoundVariants?: (Choice<T> & { class?: string; className?: string })[];
}

/** A class builder from a base, variant tables, defaults and compound variants. */
export function tv<T extends VariantTable>(config: VariantConfig<T>) {
  return (chosen: Choice<T> & { class?: string; className?: string } = {}): string => {
    const picked: Record<string, unknown> = { ...config.defaultVariants };
    for (const [key, value] of Object.entries(chosen)) {
      if (value !== undefined && key !== "class" && key !== "className") picked[key] = value;
    }
    const parts: ClassValue[] = [config.base];
    for (const [key, table] of Object.entries(config.variants ?? {})) {
      const value = picked[key];
      if (value !== undefined) parts.push(table[String(value)]);
    }
    for (const compound of config.compoundVariants ?? []) {
      const { class: extra, className, ...when } = compound;
      const matches = Object.entries(when).every(([key, value]) => picked[key] === value);
      if (matches) parts.push(extra, className);
    }
    parts.push(chosen.class, chosen.className);
    return twMerge(...parts);
  };
}

/** The variant choices a `tv()` builder takes. */
export type VariantProps<Builder> = Builder extends (chosen: infer Chosen) => string
  ? Omit<NonNullable<Chosen>, "class" | "className">
  : never;
