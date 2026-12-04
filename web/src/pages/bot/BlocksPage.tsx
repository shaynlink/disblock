import { useState } from "react";
import { Editor } from "../../components/Editor.tsx";
import { allowsGateway } from "../../lib/plan.ts";
import { useBot } from "./context.ts";

export function BlocksPage() {
  const { detail, billing, onProgramSaved } = useBot();
  const [openedAt] = useState(() => new Date());
  return (
    <Editor
      bot={detail}
      plan={billing?.plan ?? null}
      allowsGateway={allowsGateway(billing, openedAt)}
      onSaved={onProgramSaved}
    />
  );
}
