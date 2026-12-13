import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "outline" | "danger";
export type ButtonSize = "small" | "medium" | "large";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  loading?: boolean;
  loadingLabel?: string;
  icon?: ReactNode;
}

const variantClass: Record<ButtonVariant, string> = {
  primary: "sign-in-button",
  secondary: "requests-secondary-button",
  outline: "ui-button--outline",
  danger: "ui-button--danger",
};

export function Button({
  variant = "primary",
  size = "medium",
  type = "button",
  loading = false,
  loadingLabel,
  icon,
  className = "",
  children,
  disabled,
  ...buttonProps
}: ButtonProps) {
  return (
    <button
      {...buttonProps}
      type={type}
      className={`ui-button ${variantClass[variant]} ui-button--${size} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-label={loading && loadingLabel ? loadingLabel : buttonProps["aria-label"]}
    >
      {loading ? (
        <span className="ui-button__spinner" aria-hidden="true" />
      ) : icon ? (
        <span className="ui-button__icon" aria-hidden="true">{icon}</span>
      ) : null}
      {children}
    </button>
  );
}
