import { useEffect, useRef, useState } from "react";
import type { Hits, Response, SearchRequest } from "@/core/search";

type State = { key:string; hits?:Hits[]; error?:boolean; progress?:number };

// Keep a warm index while using the workspace. Discard it if an archive
// disappears, including deletions made in a different tab.
export function useSearchWorker(libraryKey:string) {
  const ref = useRef<Worker | null>(null);
  useEffect(() => () => {
    ref.current?.terminate();
    ref.current = null;
  }, [libraryKey]);
  return ref;
}

export type SearchWorker = ReturnType<typeof useSearchWorker>;
let serial = 0;

export function useSearch(worker:SearchWorker, key:string) {
  const [state,setState] = useState<State>();
  useEffect(() => {
    if (!key) return;
    const token = ++serial;
    function fail() {
      worker.current?.terminate();
      worker.current = null;
      setState({key,error:true});
    }
    const timer = setTimeout(() => {
      try {
        const w = worker.current ??= new Worker("/app/search-worker.js");
        w.onerror = w.onmessageerror = fail;
        w.onmessage = ({data}:MessageEvent<Response>) => {
          if (data.token === token) setState({...data,key});
        };
        w.postMessage({ ...JSON.parse(key), token } satisfies SearchRequest);
      } catch { fail(); }
    },120);
    return () => {
      clearTimeout(timer);
      const w = worker.current;
      if (!w) return;
      w.onmessage = w.onerror = w.onmessageerror = null;
      w.postMessage({ token:++serial, chats:[], filters:{}, jump:false });
    };
  },[key,worker]);
  return state?.key === key ? state : undefined;
}
