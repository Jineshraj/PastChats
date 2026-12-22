import { highlights } from "@/core/search";

export function Highlight({ text, query, snippet = false }: { text:string; query:string; snippet?:boolean }) {
  const ranges = highlights(text,query,snippet ? 1 : 200);
  const start = snippet ? Math.max(0,(ranges[0]?.[0] ?? 0)-55) : 0;
  const end = snippet ? Math.max(start+150,(ranges[0]?.[1] ?? 0)+35) : text.length;
  let offset = start;
  return <>
    {start>0 && "…"}
    {ranges.map(([left,right]) => {
      const before = text.slice(offset,left);
      offset = right;
      return <span key={left}>{before}<mark>{text.slice(left,right)}</mark></span>;
    })}
    {text.slice(offset,end)}{end<text.length && "…"}
  </>;
}
