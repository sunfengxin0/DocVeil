import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function deduplicateBatchFilename(name: string, existingNames: Set<string>): string {
  if (!existingNames.has(name)) return name;
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let n = 2;
  while (existingNames.has(`${base} (${n})${ext}`)) {
    n += 1;
  }
  return `${base} (${n})${ext}`;
}
