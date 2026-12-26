import type { ReactNode } from "react";
import { ADMIN_PAGE_SIZE, type AdminArchiveKind, type AdminDeleteKind } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { ADMIN_LISTS, backValue, listHref, type AdminListKind, type AdminListParams, type AdminListState } from "@/lib/admin-list";
import { cleanUpAction } from "./clean-up-actions";
import { SelectAll } from "./select-all";

// The clean-up tools every admin list shares: one click filters, search, sortable columns,
// pages, and (where rows may go) archive, restore and delete. A new admin list should use
// these rather than its own. Everything works without scripts except "Select all".

/** The result of the last action, with one click undo for archive and restore. */
export function ListNotes({ kind, state, params }: { kind: AdminListKind; state: AdminListState; params: AdminListParams }) {
  const note = Array.isArray(params.note) ? params.note[0] : params.note;
  const undo = typeof params.undo === "string" ? /^(archive|restore):([0-9a-z:,-]{1,2500})$/i.exec(params.undo) : null;
  return (
    <>
      <ErrorNote error={params.error} />
      {note ? (
        <div className="note admin-note" role="status">
          <span>{note.slice(0, 300)}</span>
          {undo && kind !== "audit" && kind !== "segments" && kind !== "audience" ? (
            <form action={cleanUpAction.bind(null, kind)}>
              <input type="hidden" name="back" value={backValue(kind, state)} />
              {undo[2]!.split(",").map((id) => (
                <input key={id} type="hidden" name="id" value={id} />
              ))}
              <button type="submit" className="plain" name="do" value={undo[1]}>
                Undo
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** Search box and one click filters. */
export function ListTools({ kind, state, label, placeholder }: { kind: AdminListKind; state: AdminListState; label: string; placeholder?: string }) {
  const { path, filters } = ADMIN_LISTS[kind];
  return (
    <>
      <form className="admin-search card" action={path} role="search">
        <label>
          {label}
          <input name="q" type="search" defaultValue={state.q} placeholder={placeholder} maxLength={120} />
        </label>
        {state.show ? <input type="hidden" name="show" value={state.show} /> : null}
        {state.sort ? <input type="hidden" name="sort" value={state.sort} /> : null}
        {state.dir === "asc" ? <input type="hidden" name="dir" value="asc" /> : null}
        <button type="submit">Find</button>
      </form>
      <nav className="admin-filters" aria-label="Filter">
        {filters.map(([k, name]) => (
          <a key={k} href={listHref(kind, state, { show: k, page: 1 })} aria-current={k === state.show ? "true" : undefined}>
            {name}
          </a>
        ))}
        {state.q ? <a href={listHref(kind, state, { q: "", page: 1 })}>Clear search</a> : null}
      </nav>
    </>
  );
}

/** A column heading that sorts, and flips when it is already the sorted one. */
export function SortHead({ kind, state, sort, first = "asc", num, children }: { kind: AdminListKind; state: AdminListState; sort: string; first?: "asc" | "desc"; num?: boolean; children: ReactNode }) {
  const on = state.sort === sort;
  const dir = on ? (state.dir === "asc" ? "desc" : "asc") : first;
  return (
    <th className={num ? "num" : undefined} aria-sort={on ? (state.dir === "asc" ? "ascending" : "descending") : undefined}>
      <a className="admin-sort" href={listHref(kind, state, { sort, dir, page: 1 })}>
        {children}
        {on ? <span aria-hidden="true">{state.dir === "asc" ? " ↑" : " ↓"}</span> : null}
      </a>
    </th>
  );
}

/** How many rows there are, and the pages. */
export function ListPages({ kind, state, total, shown, noun }: { kind: AdminListKind; state: AdminListState; total: number; shown: number; noun: [string, string] }) {
  const from = (state.page - 1) * ADMIN_PAGE_SIZE;
  const count = !shown && state.page > 1 ? "Nothing on this page." : total > ADMIN_PAGE_SIZE ? `${from + 1} to ${from + shown} of ${total.toLocaleString("en-US")} ${noun[1]}` : `${total} ${total === 1 ? noun[0] : noun[1]}`;
  return (
    <p className="admin-pages muted">
      <span>{count}</span>
      {state.page > 1 ? <a href={listHref(kind, state, { page: shown ? state.page - 1 : 1 })}>{shown ? "Previous" : "First page"}</a> : null}
      {from + shown < total ? <a href={listHref(kind, state, { page: state.page + 1 })}>Next</a> : null}
    </p>
  );
}

/** The form around a table whose rows can be archived, restored or deleted. */
export function BulkForm({ kind, state, canDelete = false, canArchive = true, action = cleanUpAction, more, children }: { kind: AdminArchiveKind | AdminDeleteKind; state: AdminListState; canDelete?: boolean; canArchive?: boolean; action?: typeof cleanUpAction; more?: ReactNode; children: ReactNode }) {
  const archived = state.show === "archived";
  return (
    <form action={action.bind(null, kind)}>
      <input type="hidden" name="back" value={backValue(kind, state)} />
      <div className="admin-bulk">
        <SelectAll />
        {canArchive ? (
          <button type="submit" className="plain" name="do" value={archived ? "restore" : "archive"}>
            {archived ? "Restore selected" : "Archive selected"}
          </button>
        ) : null}
        {more}
        {canDelete ? (
          <button type="submit" className="danger" name="do" value="delete">
            Delete selected
          </button>
        ) : null}
      </div>
      {children}
    </form>
  );
}

export function RowCheck({ id, label }: { id: string; label: string }) {
  return (
    <td>
      <label className="admin-check">
        <input type="checkbox" name="id" value={id} aria-label={`Select ${label}`} />
      </label>
    </td>
  );
}

/** One click archive or restore for one row. */
export function RowArchive({ id, label, archived, off }: { id: string; label: string; archived: boolean; off?: string }) {
  if (off) return <td className="muted">{off}</td>;
  return (
    <td>
      <button type="submit" className="plain" name="do" value={`${archived ? "restore" : "archive"}:${id}`} aria-label={`${archived ? "Restore" : "Archive"} ${label}`}>
        {archived ? "Restore" : "Archive"}
      </button>
    </td>
  );
}
