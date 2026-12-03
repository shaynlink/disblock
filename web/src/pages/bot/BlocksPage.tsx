import { Editor } from "../../components/Editor.tsx";
import { useBot } from "./context.ts";

export function BlocksPage() {
  const { detail, billing, onProgramSaved } = useBot();
  return <Editor bot={detail} plan={billing?.plan ?? null} onSaved={onProgramSaved} />;
}
