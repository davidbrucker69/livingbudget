export function ErrorNote({ error }: { error?: string | string[] }) {
  const e = Array.isArray(error) ? error[0] : error;
  return e ? <p className="error">{e.slice(0, 300)}</p> : null;
}
