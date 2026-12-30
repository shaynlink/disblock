import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "../../../components/ui.tsx";

const TYPING_MS = 300;

/** A search the server does: it waits until the typing pauses. */
export function SearchInput({
  label,
  placeholder,
  onSearch,
}: {
  label: string;
  placeholder: string;
  /** Must be stable, as a state setter is. */
  onSearch: (text: string) => void;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => onSearch(text.trim()), TYPING_MS);
    return () => window.clearTimeout(timer);
  }, [text, onSearch]);
  return (
    <div className="relative min-w-[260px] flex-1">
      <Search className="pointer-events-none absolute top-[9px] left-2.5 size-4 text-ink-muted" />
      <Input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="pl-8"
      />
    </div>
  );
}
