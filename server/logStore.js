const MAX_ENTRIES = 500;
const entries = [];
let nextId = 1;

function stringifyArg(arg) {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.stack || arg.message;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

function push(level, args) {
  entries.push({
    id: nextId++,
    timestamp: new Date().toISOString(),
    level,
    message: args.map(stringifyArg).join(' '),
  });
  if (entries.length > MAX_ENTRIES) entries.shift();
}

// Wraps console.log/info/warn/error so every existing call site (there's
// no dedicated logger in this app — it's always been plain console.*)
// also lands in an in-memory buffer the admin dashboard can read, without
// touching each call site. In-memory only — resets on restart/redeploy,
// same as this app's other single-process, no-DB assumptions; it's meant
// for "what's happening right now", not an audit trail.
export function installConsoleCapture() {
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      push(level === 'log' ? 'info' : level, args);
    };
  }
}

export function getLogs() {
  return [...entries].reverse();
}

export function clearLogs() {
  entries.length = 0;
}
