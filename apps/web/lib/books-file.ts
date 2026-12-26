import "server-only";
import { badInput } from "@livingbudget/core";
import { readDelimited, readProfitAndLossByMonth, readXlsx } from "@livingbudget/ingest";

/** An uploaded profit and loss by month (CSV or Excel), read and ready to load. */
export async function readBooksFile(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) throw badInput("Choose a file to import.");
  if (file.size > 10 * 1024 * 1024) throw badInput("Files up to 10 MB can be imported.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const xlsx = /\.xlsx$/i.test(file.name);
  const rows = xlsx ? await readXlsx(bytes) : readDelimited(new TextDecoder().decode(bytes));
  const pl = readProfitAndLossByMonth(rows);
  return { fileName: file.name, format: xlsx ? ("xlsx" as const) : ("csv" as const), months: pl.months, rejected: pl.rejected.length, monthsFound: pl.monthsFound.length };
}
