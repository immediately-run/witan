import type { ComponentProps } from "react";

/**
 * A button that can be off and still hold the keyboard's focus. A `disabled` one loses it, and the
 * reader who pressed it is then nowhere.
 */
export default function Button({ off = false, onClick, ...rest }: Omit<ComponentProps<"button">, "disabled"> & { off?: boolean }) {
  return (
    <button {...rest} aria-disabled={off || undefined} onClick={(e) => {
      if (off) e.preventDefault();
      else onClick?.(e);
    }} />
  );
}
