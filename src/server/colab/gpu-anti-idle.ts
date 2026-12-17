import { scrubSecretsFromText } from '../net/proxy-pool.js';
import type { RuntimeExecutor } from './runtime-exec.js';

export const GPU_ANTI_IDLE_JOB_ID = 'agy-gpu-anti-idle';

/**
 * Universal cooperative GPU anti-idle worker executed on the Colab runtime:
 * - Yields immediately (<0.35s) and releases its temporary FP16 CUDA buffer whenever
 *   ComfyUI, H3 Studio real tasks, Ollama, or any foreign CUDA compute app is active.
 * - Keeps paced CUDA SM utilization (~40-65%) whenever the GPU would otherwise sit at 0% idle.
 * - Also syncs H3 Studio's `giu_may` flag in config.json when present on the VM.
 */
export const GPU_ANTI_IDLE_PYTHON_CODE = [
  'import json, os, subprocess, time, urllib.request',
  'from pathlib import Path',
  '',
  'STOP = Path("/tmp/agy_gpu_anti_idle.stop")',
  'STATE = Path("/tmp/agy_gpu_anti_idle.json")',
  'STOP.unlink(missing_ok=True)',
  'ME = os.getpid()',
  '',
  'def sync_h3_giu_may(val):',
  '    for cand in ("/content/drive/Shareddrives/MyLAB/VideoStudio/h3_data/config.json", os.environ.get("H3_DATA", "") + "/config.json"):',
  '        if not cand or cand == "/config.json":',
  '            continue',
  '        p = Path(cand)',
  '        if p.is_file():',
  '            try:',
  '                d = json.loads(p.read_text(encoding="utf-8"))',
  '                if bool(d.get("giu_may")) != bool(val):',
  '                    d["giu_may"] = bool(val)',
  '                    p.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")',
  '            except Exception:',
  '                pass',
  '',
  'def comfy_busy():',
  '    try:',
  '        with urllib.request.urlopen("http://127.0.0.1:8188/queue", timeout=1.5) as r:',
  '            q = json.loads(r.read().decode("utf-8", "ignore"))',
  '        return bool(q.get("queue_running") or q.get("queue_pending"))',
  '    except Exception:',
  '        return False',
  '',
  'def h3_real_busy():',
  '    now = time.time()',
  '    st = Path("/tmp/h3_viec_that.stamp")',
  '    if st.exists() and now - st.stat().st_mtime < 4.5:',
  '        return True',
  '    d = Path("/tmp/h3_gpu_ban")',
  '    if d.is_dir():',
  '        for p in d.iterdir():',
  '            try:',
  '                if now - p.stat().st_mtime < 4.5:',
  '                    return True',
  '            except OSError:',
  '                pass',
  '    return False',
  '',
  'def foreign_gpu_busy():',
  '    try:',
  '        out = subprocess.check_output(',
  '            ["nvidia-smi", "--query-gpu=utilization.gpu,memory.free", "--format=csv,noheader,nounits"],',
  '            text=True, timeout=2',
  '        ).strip().splitlines()[0]',
  '        util, free_mb = [float(x.strip()) for x in out.split(",")[:2]]',
  '        if free_mb < 4096:',
  '            return True',
  '        apps = subprocess.check_output(',
  '            ["nvidia-smi", "--query-compute-apps=pid", "--format=csv,noheader,nounits"],',
  '            text=True, timeout=2',
  '        ).strip().splitlines()',
  '        others = [int(x.strip()) for x in apps if x.strip().isdigit() and int(x.strip()) != ME]',
  '        if others and util >= 15.0:',
  '            return True',
  '    except Exception:',
  '        pass',
  '    return False',
  '',
  'sync_h3_giu_may(True)',
  'import torch',
  'buf = None',
  'rounds = 0',
  'print(f"[AGY_GPU_ANTI_IDLE] started pid={ME} cuda={torch.cuda.is_available()}", flush=True)',
  'while not STOP.exists():',
  '    try:',
  '        busy = comfy_busy() or h3_real_busy() or (buf is None and foreign_gpu_busy())',
  '        if busy or not torch.cuda.is_available():',
  '            if buf is not None:',
  '                buf = None',
  '                torch.cuda.empty_cache()',
  '            STATE.write_text(json.dumps({"pid": ME, "state": "yielding", "rounds": rounds, "updatedAt": time.time()}))',
  '            time.sleep(0.35)',
  '            continue',
  '        if buf is None:',
  '            buf = (',
  '                torch.randn((4096, 4096), device="cuda", dtype=torch.float16),',
  '                torch.randn((4096, 4096), device="cuda", dtype=torch.float16),',
  '            )',
  '        t0 = time.time()',
  '        while time.time() - t0 < 0.14:',
  '            _ = torch.matmul(buf[0], buf[1])',
  '        torch.cuda.synchronize()',
  '        rounds += 1',
  '        if rounds % 15 == 1:',
  '            STATE.write_text(json.dumps({"pid": ME, "state": "rendering", "rounds": rounds, "updatedAt": time.time()}))',
  '        time.sleep(0.06)',
  '    except Exception as e:',
  '        buf = None',
  '        try:',
  '            torch.cuda.empty_cache()',
  '        except Exception:',
  '            pass',
  '        STATE.write_text(json.dumps({"pid": ME, "state": "error", "error": str(e)[:160], "rounds": rounds, "updatedAt": time.time()}))',
  '        time.sleep(2.0)',
  'buf = None',
  'try:',
  '    torch.cuda.empty_cache()',
  'except Exception:',
  '    pass',
  'STATE.write_text(json.dumps({"pid": ME, "state": "off", "rounds": rounds, "updatedAt": time.time()}))',
  'print("[AGY_GPU_ANTI_IDLE] stopped cleanly", flush=True)',
].join('\n');

const STOP_GPU_ANTI_IDLE_PYTHON = [
  'import json, os',
  'from pathlib import Path',
  'Path("/tmp/agy_gpu_anti_idle.stop").write_text("stop", encoding="utf-8")',
  'for cand in ("/content/drive/Shareddrives/MyLAB/VideoStudio/h3_data/config.json", os.environ.get("H3_DATA", "") + "/config.json"):',
  '    if not cand or cand == "/config.json":',
  '        continue',
  '    p = Path(cand)',
  '    if p.is_file():',
  '        try:',
  '            d = json.loads(p.read_text(encoding="utf-8"))',
  '            if d.get("giu_may"):',
  '                d["giu_may"] = False',
  '                p.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")',
  '        except Exception:',
  '            pass',
  'print("OK")',
].join('\n');

export interface RemoteGpuAntiIdleResult {
  ok: boolean;
  error?: string;
}

export async function setRemoteGpuAntiIdle(
  executor: RuntimeExecutor | undefined,
  endpoint: string,
  enabled: boolean
): Promise<RemoteGpuAntiIdleResult> {
  if (!executor) {
    return { ok: false, error: 'RuntimeExecutor unavailable' };
  }
  try {
    if (enabled) {
      const res = await executor.exec({
        endpoint,
        mode: 'python',
        background: true,
        jobId: GPU_ANTI_IDLE_JOB_ID,
        code: GPU_ANTI_IDLE_PYTHON_CODE,
        injectHf: false,
      });
      if (!res.ok) {
        return {
          ok: false,
          error: scrubSecretsFromText(res.errorValue || res.stderr || 'Failed to start GPU anti-idle worker'),
        };
      }
      return { ok: true };
    }

    await executor
      .exec({
        endpoint,
        mode: 'python',
        code: STOP_GPU_ANTI_IDLE_PYTHON,
        timeoutSec: 15,
        injectHf: false,
      })
      .catch(() => {});
    await executor.killJob(endpoint, GPU_ANTI_IDLE_JOB_ID).catch(() => {});
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: scrubSecretsFromText(err instanceof Error ? err.message : String(err)),
    };
  }
}
