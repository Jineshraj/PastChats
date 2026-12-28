import { useEffect, useState } from "react";

type Status = "checking" | "repairing" | "ready" | "unavailable";

export function useOfflineStatus() {
  const [status,setStatus] = useState<Status>("checking");
  const [update,setUpdate] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) {
      setStatus("unavailable");
      return;
    }
    const workers = navigator.serviceWorker;
    const cleanup = new AbortController();
    const { signal } = cleanup;
    let registration: ServiceWorkerRegistration | undefined;
    let cancelProbe = () => {};

    // Being online or having a registration doesn't establish that the
    // controlling version still has every asset required for offline use.
    function check() {
      if (signal.aborted) return;
      const worker = workers.controller;
      setUpdate(!!registration?.waiting && !!worker);
      cancelProbe();
      if (!worker) {
        setStatus(registration?.installing || registration?.active ? "checking" : "unavailable");
        return;
      }
      const {port1,port2} = new MessageChannel();
      let timer = window.setTimeout(() => finish(false),5000);
      cancelProbe = () => {
        window.clearTimeout(timer);
        port1.close();
      };
      function finish(ok:boolean) {
        cancelProbe();
        setStatus(ok ? "ready" : "unavailable");
      }
      port1.onmessage = event => {
        if (event.data==="repairing") {
          setStatus("repairing");
          window.clearTimeout(timer);
          timer=window.setTimeout(()=>finish(false),18000);
        } else finish(event.data === true);
      };
      try { worker.postMessage(navigator.onLine ? "repair-shell" : "check-shell",[port2]); }
      catch { finish(false); }
    }
    function watchInstall() {
      const installing = registration?.installing;
      installing?.addEventListener("statechange",check,{signal});
      check();
    }
    function onVisible() {
      if (document.visibilityState === "visible") check();
    }
    workers.addEventListener("controllerchange",check,{signal});
    document.addEventListener("visibilitychange",onVisible,{signal});
    window.addEventListener("pageshow",check,{signal});
    window.addEventListener("offline",check,{signal});
    window.addEventListener("online",check,{signal});
    workers.register("/app/sw.js",{scope:"/app/",updateViaCache:"none"}).then(reg => {
      if (signal.aborted) return;
      registration = reg;
      reg.addEventListener("updatefound",watchInstall,{signal});
      watchInstall();
      // Some static hosts can't set Service-Worker-Allowed. The canonical
      // workspace still works offline without the optional redirect.
      workers.register("/app/sw.js",{scope:"/app",updateViaCache:"none"}).catch(() => {});
    }).catch(check);
    return () => {
      cleanup.abort();
      cancelProbe();
    };
  },[]);
  return {status,update};
}
