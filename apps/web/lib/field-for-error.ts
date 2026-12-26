/**
 * The box a setup message is about, or null when it is about the whole step. The server words its
 * messages around what was typed or the line's own name, so those are what this looks for. When
 * more than one box could be meant it says none: pointing at the wrong one is worse.
 */
export function fieldForError(form: HTMLElement, message: string): HTMLInputElement | null {
  const inputs = [...form.querySelectorAll<HTMLInputElement>("input")];
  // "abc" does not read as an amount.
  const typed = /^"(.*)" does not read as an amount/.exec(message)?.[1];
  if (typed !== undefined) return inputs.find((i) => i.inputMode === "decimal" && i.value.trim() === typed) ?? null;

  // Everything else names its line, which is the row's heading.
  const rows = [...form.querySelectorAll("fieldset")].filter((f) => {
    const name = f.querySelector("legend")?.textContent?.trim();
    return !!name && message.includes(name);
  });
  if (rows.length !== 1) return null;
  const inRow = inputs.filter((i) => rows[0]!.contains(i));
  const wanted = /yearly rate/.test(message)
    ? inRow.filter((i) => /yearly rate/i.test(i.labels?.[0]?.textContent ?? ""))
    : /\b(date|payday)\b/.test(message)
      ? inRow.filter((i) => i.type === "date")
      : [];
  return wanted.length === 1 ? wanted[0]! : null;
}
