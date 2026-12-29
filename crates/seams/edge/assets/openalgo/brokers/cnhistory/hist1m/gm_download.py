import argparse
import os
import re
import subprocess
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

if __package__:
    from . import store
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import store

CREATE_NO_WINDOW = 0x08000000


def _env_files(root=None, u_root=None):
    paths = []
    if u_root:
        paths += [Path(u_root) / "app" / ".env", Path(u_root) / "data" / ".env"]
    if root:
        p = Path(root).resolve()
        paths += [p.parent / ".env", p.parent.parent / "app" / ".env", p / ".env"]
    paths.append(Path(__file__).resolve().parents[3] / ".env")
    paths.append(Path(__file__).resolve().parents[3].parent / "data" / ".env")
    seen = set()
    for p in paths:
        s = str(p)
        if s not in seen:
            seen.add(s)
            yield p


def _dotenv_value(key, root=None, u_root=None):
    for env_file in _env_files(root, u_root):
        try:
            lines = env_file.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        for line in lines:
            s = line.strip()
            if s.startswith("export "):
                s = s[7:].strip()
            k, sep, v = s.partition("=")
            if sep and k.strip() == key:
                return v.strip().strip('"').strip("'")
    return ""


def _service_token():
    try:
        out = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "Get-CimInstance Win32_Process -Filter \"Name='gmterm-serv.exe'\" | Select-Object -ExpandProperty CommandLine"],
            capture_output=True, text=True, timeout=15, creationflags=CREATE_NO_WINDOW,
        ).stdout or ""
    except Exception:
        return ""
    m = re.search(r"--token=([0-9a-fA-F]+)", out)
    return m.group(1) if m else ""


def get_gm_token(root=None, u_root=None, force_service=False):
    if not force_service:
        tok = (os.environ.get("GM_TOKEN") or "").strip() or _dotenv_value("GM_TOKEN", root, u_root)
        if tok:
            return tok
    return _service_token()


def _load_gm(root=None):
    os.environ["PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION"] = "python"
    deps = Path(os.environ["CNGM_GM_DEPS"]) if os.environ.get("CNGM_GM_DEPS") else Path(__file__).resolve().parents[3] / "gmdeps"
    cands = [deps]
    for base in ([Path(root).resolve()] if root else []) + [Path.cwd().resolve()]:
        cands += [p / sub for p in (base, *base.parents) for sub in ("gmdeps", "app/gmdeps")]
    for d in cands:
        if (d / "gm").is_dir():
            deps = d
            break
    sys.path.insert(0, str(deps))
    for dll_dir in (deps / "gm" / "csdk", deps / "csdk"):
        if dll_dir.is_dir() and hasattr(os, "add_dll_directory"):
            os.add_dll_directory(str(dll_dir))
    import pandas as pd
    import gm.api as gm
    return gm, pd


def _run_worker(root, syms, start_time, end_time):
    sys.stdout.flush()
    out_pipe = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
    devnull = os.open(os.devnull, os.O_WRONLY)
    os.dup2(devnull, 1)
    os.dup2(devnull, 2)
    os.close(devnull)
    gm, pd = _load_gm(root)
    token = get_gm_token(root)
    if token:
        gm.set_token(token)
    conn = store.open_db(root, "cn_futures")
    conn.execute("PRAGMA busy_timeout=60000")
    ok_syms, total_bars = 0, 0
    try:
        fut_ex = download_fut_exchange()
        for sym in syms:
            ex = fut_ex.get(sym) or fut_ex.get(sym[:-1])
            gm_sym = f"{ex}.{sym[:-1]}"
            rows = None
            for attempt in (0, 1):
                try:
                    df = gm.history(symbol=gm_sym, frequency="60s", start_time=start_time,
                                    end_time=end_time, adjust=gm.ADJUST_NONE, df=True)
                    rows = [
                        (sym, ex, int(pd.Timestamp(r.eob).timestamp() * 1000),
                         float(r.open), float(r.high), float(r.low), float(r.close),
                         float(r.volume), None, float(r.position) if pd.notna(r.position) else None)
                        for r in df.itertuples()
                    ] if df is not None else []
                    break
                except Exception as exc:
                    if attempt == 1:
                        out_pipe.write(f"ERROR {sym} {type(exc).__name__}\n")
                        rows = None
                    else:
                        fresh = get_gm_token(root, force_service=True)
                        if fresh:
                            gm.set_token(fresh)
            if rows:
                store.insert_bars(conn, rows)
                conn.commit()
                ok_syms += 1
                total_bars += len(rows)
            out_pipe.write(f"{sym} rows={len(rows) if rows is not None else -1}\n")
    finally:
        conn.close()
    out_pipe.write(f"WORKER_DONE symbols={len(syms)} ok={ok_syms} bars={total_bars}\n")
    out_pipe.flush()
    os._exit(0)


def download_fut_exchange():
    if __package__:
        from .download import FUT_EXCHANGE
    else:
        from download import FUT_EXCHANGE
    return FUT_EXCHANGE


def download_gm_futures(root, symbols=None, days=176, workers=4, log=None):
    if __package__:
        from .download import FUTURES_SYMBOLS
    else:
        from download import FUTURES_SYMBOLS
    syms = list(symbols or FUTURES_SYMBOLS)
    workers = max(1, min(int(workers), len(syms)))
    start_time = (date.today() - timedelta(days=days)).strftime("%Y-%m-%d 00:00:00")
    end_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    token = get_gm_token(root)
    if not token:
        raise RuntimeError("GM token not found")
    env = {k: v for k, v in os.environ.items() if k != "GM_TOKEN"}
    procs = []
    for i in range(workers):
        chunk = syms[i::workers]
        if not chunk:
            continue
        penv = dict(env, GM_TOKEN=token, PYTHONDONTWRITEBYTECODE="1")
        proc = subprocess.Popen(
            [sys.executable, "-B", __file__, "--worker", "--root", str(root),
             "--start", start_time, "--end", end_time, "--symbols", ",".join(chunk)],
            env=penv, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", creationflags=CREATE_NO_WINDOW,
        )
        procs.append((i, proc))
    results = []
    for i, proc in procs:
        out, err = proc.communicate()
        lines = [ln for ln in (out or "").splitlines() if ln.strip()]
        results.extend(lines)
        if log:
            for ln in lines:
                log(f"gm[{i}] {ln}")
            if proc.returncode != 0 and err:
                log(f"gm[{i}] rc={proc.returncode} stderr_tail={err[-200:]}")
    if log:
        log(f"gm-futures done workers={len(procs)}")
    return results


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=str(store.default_dir()))
    ap.add_argument("--days", type=int, default=176)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--worker", action="store_true")
    ap.add_argument("--start")
    ap.add_argument("--end")
    ap.add_argument("--symbols")
    args = ap.parse_args()
    if args.worker:
        syms = [s for s in (args.symbols or "").split(",") if s and s[:-1] in download_fut_exchange()]
        _run_worker(args.root, syms, args.start, args.end)
        return
    download_gm_futures(
        args.root, days=args.days, workers=args.workers,
        log=lambda m: print(m, file=sys.stderr, flush=True),
    )


if __name__ == "__main__":
    main()
