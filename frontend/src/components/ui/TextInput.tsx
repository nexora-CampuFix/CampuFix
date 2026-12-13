import { useId, type InputHTMLAttributes } from "react";

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  id?: string;
  label: string;
  error?: string;
  helperText?: string;
  fieldClassName?: string;
}

export function TextInput({
  id,
  label,
  error,
  helperText,
  fieldClassName = "",
  className = "",
  required,
  disabled,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ...inputProps
}: TextInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-help`;
  const describedBy = [ariaDescribedBy, error ? errorId : null, helperText ? helperId : null]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <div className={`form-field ${fieldClassName}`.trim()}>
      <label htmlFor={inputId}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        {...inputProps}
        id={inputId}
        className={className}
        required={required}
        disabled={disabled}
        aria-invalid={error ? true : ariaInvalid}
        aria-describedby={describedBy}
      />
      {helperText && <span className="field-helper" id={helperId}>{helperText}</span>}
      {error && <span className="field-error" id={errorId}>{error}</span>}
    </div>
  );
}
