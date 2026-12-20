type Fields = Record<string, unknown>;

function emit(level: 'info' | 'warn' | 'error', msg: string, fields: Fields = {}): void {
  if (process.env.VITEST || process.env.LOG_SILENT === '1') return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (msg: string, fields?: Fields) => emit('info', msg, fields),
  warn: (msg: string, fields?: Fields) => emit('warn', msg, fields),
  error: (msg: string, fields?: Fields) => emit('error', msg, fields),
};
