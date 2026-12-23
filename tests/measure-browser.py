"""Sample the isolated Chromium process tree during a local synthetic ZIP import."""
import pathlib
import subprocess
import sys
import tempfile
import time
import zipfile
import psutil

mib = 1024 ** 2
size = int(sys.argv[1])
boundary = "--backup" in sys.argv
if boundary and size != 1023:
    raise SystemExit("The backup boundary test uses 1023 --backup")
if size not in (64, 256, 1023):
    raise SystemExit("Use 64, 256 or 1023 MiB of synthetic payloads.")
if psutil.virtual_memory().available < 1800*mib:
    raise SystemExit("Insufficient system headroom for the memory test.")
with tempfile.TemporaryDirectory(prefix="pastchats-stress-") as tmp:
    path = pathlib.Path(tmp) / "synthetic.zip"
    units = (size + 63) // 64
    with zipfile.ZipFile(path, "w", zipfile.ZIP_STORED) as z:
        z.writestr("_chat.txt", "".join(
            f"31/01/26, 10:15 - Alex: item{i}.bin (file attached)\n"
            for i in range(units)))
        for i in range(units):
            with z.open(f"item{i}.bin", "w") as dest:
                for n in range(min(64, size-64*i)):
                    dest.write(bytes([n+i])*mib)
                if boundary and i == units-1:
                    dest.write(bytes(mib-4096))
    print("ZIP size", path.stat().st_size,flush=True)
    cmd = ["node", "tests/readiness-browser.mjs", "chrome", "stress", str(path)]
    if boundary:
        assert path.stat().st_size < 1024*mib
        cmd.extend(["--backup", "--staging"])
    with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
                          errors="replace") as run:
        root = psutil.Process(run.pid)
        samples = []
        stopped = False
        while run.poll() is None:
            started = time.time()
            rss = private = 0
            try:
                for p in root.children(recursive=True):
                    try:
                        if p.name().lower() != "chrome.exe":
                            continue
                        mem = p.memory_info()
                        rss += mem.rss
                        private += getattr(mem, "private", 0)
                    except (psutil.NoSuchProcess, psutil.AccessDenied):
                        continue
            except psutil.NoSuchProcess:
                break
            if rss:
                samples.append((int(started*1000),rss,private))
            if not stopped and psutil.virtual_memory().available < 1200*mib:
                run.stdin.write("cancel\n")
                run.stdin.flush()
                stopped = True
            time.sleep(max(0.01, 0.1-(time.time()-started)))
        log = run.stdout.read()
        print(log)
        if run.returncode:
            raise SystemExit(run.returncode)
        def marker(name):
            return next(int(line.split()[1]) for line in log.splitlines() if line.startswith(name+" "))
        begin, end = marker("BEGIN"), marker("END")
        window = [s for s in samples if begin<=s[0]<=end]
        baseline = [s for s in samples if s[0]<begin][-1]
        print("Samples",len(window),"elapsed ms",end-begin)
        for i,label in [(1,"RSS"),(2,"Private bytes")]:
            print(label,"baseline MiB",round(baseline[i]/mib,1),
                  "peak MiB",round(max(s[i] for s in window)/mib,1))
        if boundary:
            print("Peak RSS through restore MiB", round(max(s[1] for s in samples)/mib,1))
