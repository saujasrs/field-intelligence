import { clsx } from "clsx";
import type { ButtonHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" };

export function Button({ variant = "secondary", className, type = "button", ...props }: Props) {
  return <button type={type} className={twMerge(clsx("button", `button-${variant}`, className))} {...props} />;
}

