import { spawn } from "node:child_process";
import { once } from "node:events";

/** Isolated lifecycle experiment. Its only presentation is an external process. */
export async function openExternalPreview(kind, launch, approve) {
  if (kind !== "desktop" && kind !== "mobile")
    throw new Error("An external provider requires a desktop or mobile target");
  const plan = {
    executable: launch.executable,
    args: [...launch.args],
    cwd: launch.cwd,
  };
  if (!(await approve(plan))) return;
  const child = spawn(plan.executable, plan.args, {
    cwd: plan.cwd,
    shell: false,
    stdio: "ignore",
  });
  await once(child, "spawn");
  const completed = once(child, "exit");
  return {
    kind,
    surface: { type: "external", pid: child.pid },
    completed,
    dispose() {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    },
  };
}
