import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { deletionSnapshot, destinations, pathTo, subtree, type Item } from "@/core/library";
import { applyAction } from "@/db/library";

export type Dialog =
  | { type: "create"; kind: "folder" | "conversation"; parentId: string }
  | { type: "rename" | "move" | "delete"; item: Item };

type Props = { dialog: Dialog; items: Item[]; close: () => void; done: (id?: string) => void };

export function EntryDialog({ dialog, items, close, done }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const item = "item" in dialog ? dialog.item : undefined;
  const kind = dialog.type === "create" ? dialog.kind : dialog.item.kind;
  const title = { create: "New", rename: "Rename", move: "Move", delete: "Delete" }[dialog.type] + " " + kind;
  const choices = destinations(items, item);
  const [count] = useState(() => item ? subtree(items, item.id).size : 0);
  const [reviewed] = useState(()=>dialog.type==="delete" ? deletionSnapshot(items,dialog.item.id) : undefined);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.select();
    return () => dialog.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "");
    const parentId = String(data.get("parent"));
    try {
      switch (dialog.type) {
        case "create": {
          const created = await applyAction({ type: "create", kind: dialog.kind, name, parentId });
          done(created?.id);
          break;
        }
        case "rename":
          await applyAction({ type: "rename", id: dialog.item.id, name });
          done();
          break;
        case "move":
          await applyAction({ type: "move", id: dialog.item.id, parentId });
          done(parentId);
          break;
        case "delete":
          await applyAction({ type: "delete", id: dialog.item.id, count, reviewed });
          done(dialog.item.parentId);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
      setBusy(false);
    }
  }

  return <dialog ref={ref} onCancel={close} aria-labelledby="dialog-title">
    <form onSubmit={submit} className="grid gap-4">
      <div className="flex justify-between items-center">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" title="Close" onClick={close}><X/></button>
      </div>
      {dialog.type === "delete" && <p>Delete <bdi>{item?.name}</bdi>{count > 1 && " and " + (count - 1) + " nested entries"} from this browser? Messages, files and bookmarks in this selection will be erased. This cannot be undone.</p>}
      {(dialog.type === "rename" || dialog.type === "create") && <label>Name
        <input name="name" dir="auto" autoFocus autoComplete="off" spellCheck={false} required defaultValue={item?.name} maxLength={200}/>
      </label>}
      {(dialog.type === "create" || dialog.type === "move") && <label>{item ? "Move “" + item.name + "” to" : "Location"}
        <select name="parent" required defaultValue={dialog.type === "create" ? dialog.parentId : ""}>
          <option value="" disabled>Choose a folder</option>
          {choices.map(i => <option key={i.id} value={i.id}>{pathTo(items, i).map(i => i.name).join(" / ")}</option>)}
        </select>
        {!choices.length && <p>Create another folder in this platform first.</p>}
      </label>}
      {dialog.type === "create" && kind === "conversation" && <p>Creates an empty entry. To read a WhatsApp export, choose Import chat instead.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <button disabled={busy || (dialog.type === "move" && !choices.length)} className={dialog.type === "delete" ? "btn danger" : "btn primary"}>
          {{ create: "Create", rename: "Save", move: "Move", delete: "Delete" }[dialog.type]}
        </button>
      </div>
    </form>
  </dialog>;
}
