// Loaded into the SERVER process with `node --import` by tests/load/run.js.
// Every second it appends one line to LOAD_MONITOR_FILE with what the server process is using.
// Running inside the process gives exact figures on every operating system and costs almost nothing.
//
// process_cpu_percent is the share of ONE core used by the whole process, including the threads that
// run SQLite and bcrypt, so it can go above 100.
// event_loop_delay_*: how late the Node.js event loop runs its timers. A value that grows under load
// means JavaScript on the main thread is saturated.
import fs from 'node:fs';
import os from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';

const file = process.env.LOAD_MONITOR_FILE;
const RESOLUTION_MS = 10;

// The histogram measures how long the timer really took, which includes its own 10 ms interval.
const lateBy = (nanoseconds) => Math.max(0, nanoseconds / 1e6 - RESOLUTION_MS);

function systemTimes() {
  let idle = 0;
  let total = 0;

  for (const cpu of os.cpus()) {
    idle += cpu.times.idle;
    total += Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
  }

  return { idle, total };
}

if (file) {
  // Appends when the file exists, so that runs made on different days or with --only
  // keep their resource figures (the runner deletes the file before a complete campaign).
  if (!fs.existsSync(file)) {
    fs.writeFileSync(
      file,
      'timestamp_ms,process_cpu_percent,rss_mb,heap_used_mb,event_loop_delay_mean_ms,event_loop_delay_p99_ms,event_loop_delay_max_ms,system_cpu_percent\n'
    );
  }

  const delay = monitorEventLoopDelay({ resolution: RESOLUTION_MS });
  delay.enable();

  let lastCpu = process.cpuUsage();
  let lastTime = process.hrtime.bigint();
  let lastSystem = systemTimes();

  const timer = setInterval(() => {
    const now = process.hrtime.bigint();
    const cpu = process.cpuUsage();
    const system = systemTimes();

    const elapsedMicroseconds = Number(now - lastTime) / 1000;
    const cpuMicroseconds = cpu.user - lastCpu.user + (cpu.system - lastCpu.system);
    const systemTotal = system.total - lastSystem.total;
    const systemBusy = systemTotal > 0 ? (1 - (system.idle - lastSystem.idle) / systemTotal) * 100 : 0;
    const memory = process.memoryUsage();
    const mean = Number.isFinite(delay.mean) ? lateBy(delay.mean) : 0;

    fs.appendFileSync(
      file,
      [
        Date.now(),
        ((cpuMicroseconds / elapsedMicroseconds) * 100).toFixed(1),
        (memory.rss / 1024 / 1024).toFixed(1),
        (memory.heapUsed / 1024 / 1024).toFixed(1),
        mean.toFixed(2),
        lateBy(delay.percentile(99)).toFixed(2),
        lateBy(delay.max).toFixed(2),
        systemBusy.toFixed(1),
      ].join(',') + '\n'
    );

    delay.reset();
    lastCpu = cpu;
    lastTime = now;
    lastSystem = system;
  }, 1000);

  timer.unref();
}
