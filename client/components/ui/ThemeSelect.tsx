
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./ThemeSelect.module.css";

type ThemeSelectProps<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  excludeSelectedOption?: boolean;
};

export function ThemeSelect<T extends string>({ label, value, options, onChange, excludeSelectedOption = false }: ThemeSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const displayedOptions = excludeSelectedOption ? options.filter((option) => option.value !== value) : options;

  useEffect(() => {
    if (!open) return;
    optionRefs.current[excludeSelectedOption ? 0 : selectedIndex]?.focus();
    function dismiss(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, selectedIndex, excludeSelectedOption, displayedOptions.length]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
    if (event.key === "Tab") setOpen(false);
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      const focusedIndex = optionRefs.current.findIndex((option) => option === document.activeElement);
      const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? displayedOptions.length - 1
        : (focusedIndex + (event.key === "ArrowDown" ? 1 : -1) + displayedOptions.length) % displayedOptions.length;
      optionRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div className={styles.root} ref={rootRef} onKeyDown={handleKeyDown} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={triggerRef} className={`${styles.trigger} ${open ? styles.open : ""}`} type="button"
        aria-label={`${label}: ${options[selectedIndex]?.label ?? "Select"}`} aria-haspopup={excludeSelectedOption ? "menu" : "listbox"}
        aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)}>
        <span>{options[selectedIndex]?.label ?? "Select"}</span><ChevronDown aria-hidden="true" />
      </button>
      {open ? (
        <div className={styles.menu} id={menuId} role={excludeSelectedOption ? "menu" : "listbox"} aria-label={label}>
          {displayedOptions.map((option, index) => (
            <button key={option.value} ref={(node) => { optionRefs.current[index] = node; }}
              className={`${styles.option} ${option.value === value ? styles.selected : ""}`}
              role={excludeSelectedOption ? "menuitem" : "option"} aria-selected={excludeSelectedOption ? undefined : option.value === value} tabIndex={-1} type="button"
              onClick={() => { onChange(option.value); setOpen(false); triggerRef.current?.focus(); }}>
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
