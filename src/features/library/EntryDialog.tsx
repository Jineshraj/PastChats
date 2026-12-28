import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { deletionSnapshot, destinations, subtree, type Item } from "@/core/library";
import { chatDates, type LibraryInfo } from "@/core/libraryInfo";
import { applyAction } from "@/db/library";

export type Dialog =
  | { type: "create"; kind: "folder" | "conversation"; parentId: string }
  | { type: "rename" | "move" | "delete"; item: Item };

type Props = { dialog: Dialog; items: Item[]; info: LibraryInfo; close: () => void; done: (id?: string) => void };

export function EntryDialog({ dialog, items, info, close, done }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const item = "item" in dialog ? dialog.item : undefined;
  const kind = dialog.type === "create" ? dialog.kind : dialog.item.kind;
  const title = { create: "New", rename: "Rename", move: "Move", delete: "Delete" }[dialog.type] + " " + kind;
  const choices = destinations(items, item);
  const [name,setName]=useState(item?.name ?? "");
  const [parent,setParent]=useState(dialog.type==="create" ? dialog.parentId : "");
  const conflict=kind==="conversation" && dialog.type!=="delete" &&
    !(dialog.type==="rename" && name.trim()===item?.name) &&
    info.conflicts(dialog.type==="rename" ? dialog.item.parentId : parent,[name],item?.id)>0;
  const [count] = useState(() => item ? subtree(items, item.id).size : 0);
  const [reviewed] = useState(()=>dialog.type==="delete" ? deletionSnapshot(items,dialog.item.id) : undefined);
  useLayoutEffect(() => {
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
      {item && <p><strong><bdi>{info.path(item)}</bdi></strong><br/>
        {[info.count(item),item.kind==="conversation" && chatDates(item)].filter(Boolean).join(" · ")}
      </p>}
      {dialog.type === "delete" && <p>Delete this {kind}{count > 1 && " and " + (count - 1) + " nested entries"} from this browser? Messages, files and bookmarks in this selection will be erased. This cannot be undone.</p>}
      {(dialog.type === "rename" || dialog.type === "create") && <label>Name
        <input name="name" dir="auto" autoFocus autoComplete="off" spellCheck={false} required value={name} onChange={e=>setName(e.target.value)} maxLength={200}/>
      </label>}
      {(dialog.type === "create" || dialog.type === "move") && <label>{item ? "Move to" : "Location"}
        <select name="parent" required value={parent} onChange={e=>setParent(e.target.value)}>
          <option value="" disabled>Choose a folder</option>
          {choices.map(i => <option key={i.id} value={i.id}>{info.path(i)}</option>)}
        </select>
        {!choices.length && <p>Create another folder in this platform first.</p>}
      </label>}
      {dialog.type === "create" && kind === "conversation" && <p>You can import a chat into this conversation after creating it.</p>}
      {conflict && <p role="status">A chat with this name already exists here. Both will be kept.</p>}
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
