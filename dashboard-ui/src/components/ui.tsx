import { useEffect, useRef } from "react";
import type { ComponentChildren } from "preact";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  X,
} from "lucide-react";
import { PAGE_SIZES, type PagedList } from "../hooks/usePagedList";
import { fNum, statusClass } from "../utils/format";

export function Card(props: {
  title?: ComponentChildren;
  right?: ComponentChildren;
  children: ComponentChildren;
  class?: string;
}) {
  return (
    <section class={`card ${props.class ?? ""}`}>
      {(props.title || props.right) && (
        <div class="card-head">
          {props.title && <h2>{props.title}</h2>}
          {props.right && <div class="right">{props.right}</div>}
        </div>
      )}
      {props.children}
    </section>
  );
}

export function Kpi(props: {
  label: string;
  value: ComponentChildren;
  sub?: ComponentChildren;
  tone?: "warning" | "error";
}) {
  return (
    <section class="card kpi">
      <div class="label">{props.label}</div>
      <div class={`value ${props.tone ? `t-${props.tone}` : ""}`}>
        {props.value}
      </div>
      {props.sub && <div class="sub">{props.sub}</div>}
    </section>
  );
}

/** Shown in place of a feature's numbers when the feature is switched off. */
export function FeatureOff(props: { what: string; option: string }) {
  return (
    <p class="off">
      {props.what} is off. Enable it with <code>{props.option}</code>.
    </p>
  );
}

const METHOD_TONE: Record<string, string> = {
  GET: "success",
  POST: "info",
  PUT: "warning",
  PATCH: "warning",
  DELETE: "error",
};
export const MethodBadge = ({ method }: { method: string }) => (
  <span class={`badge ${METHOD_TONE[method] ?? ""}`}>{method}</span>
);
export const StatusBadge = ({ code }: { code: number }) => (
  <span class={`badge ${statusClass(code)}`}>{code}</span>
);

export function SearchBox(props: {
  value: string;
  onInput: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label class="search">
      <Search size={14} aria-hidden="true" />
      <span class="sr-only">{props.placeholder}</span>
      <input
        class="input"
        type="search"
        value={props.value}
        placeholder={props.placeholder}
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />
    </label>
  );
}

export function Segmented<T extends string>(props: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
}) {
  return (
    <div class="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          type="button"
          key={o}
          aria-pressed={o === props.value}
          onClick={() => props.onChange(o)}
        >
          {props.format ? props.format(o) : o}
        </button>
      ))}
    </div>
  );
}

export function SortHeader<T>(props: {
  list: PagedList<T>;
  col: string;
  children: ComponentChildren;
  num?: boolean;
}) {
  const s = props.list.sort;
  const active = s?.key === props.col;
  return (
    <th
      class={props.num ? "num" : undefined}
      aria-sort={
        active ? (s!.dir === "asc" ? "ascending" : "descending") : undefined
      }
    >
      <button type="button" onClick={() => props.list.toggleSort(props.col)}>
        {props.children}
        {active &&
          (s!.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );
}

export function Pager<T>(props: { list: PagedList<T>; noun: string }) {
  const { page, pageCount, pageSize, total, start, setPage, setPageSize } =
    props.list;
  const nums = pageNumbers(page, pageCount);
  return (
    <nav class="pager" aria-label={`${props.noun} pages`}>
      <span>
        {total
          ? `Showing ${fNum(start + 1)}–${fNum(Math.min(start + pageSize, total))} of ${fNum(total)} ${props.noun}`
          : `No ${props.noun}`}
      </span>
      <div class="pages">
        <label class="hide-sm">
          <span class="sr-only">Rows per page</span>
          <select
            class="select"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.currentTarget.value))}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n} rows
              </option>
            ))}
          </select>
        </label>
        <PageBtn label="First page" disabled={page === 1} go={() => setPage(1)}>
          <ChevronsLeft size={14} />
        </PageBtn>
        <PageBtn
          label="Previous page"
          disabled={page === 1}
          go={() => setPage(page - 1)}
        >
          <ChevronLeft size={14} />
        </PageBtn>
        {nums.map((n, i) =>
          n === 0 ? (
            <span key={`gap${i}`} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              type="button"
              key={n}
              class="btn"
              aria-current={n === page ? "page" : undefined}
              onClick={() => setPage(n)}
            >
              {n}
            </button>
          ),
        )}
        <PageBtn
          label="Next page"
          disabled={page === pageCount}
          go={() => setPage(page + 1)}
        >
          <ChevronRight size={14} />
        </PageBtn>
        <PageBtn
          label="Last page"
          disabled={page === pageCount}
          go={() => setPage(pageCount)}
        >
          <ChevronsRight size={14} />
        </PageBtn>
      </div>
    </nav>
  );
}

const PageBtn = (p: {
  label: string;
  disabled: boolean;
  go: () => void;
  children: ComponentChildren;
}) => (
  <button
    type="button"
    class="btn"
    aria-label={p.label}
    disabled={p.disabled}
    onClick={p.go}
  >
    {p.children}
  </button>
);

/** Page numbers around the current one; 0 marks a gap. */
function pageNumbers(page: number, count: number): number[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const set = new Set([1, count, page - 1, page, page + 1]);
  const nums = [...set]
    .filter((n) => n >= 1 && n <= count)
    .sort((a, b) => a - b);
  const out: number[] = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1] > 1) out.push(0);
    out.push(n);
  });
  return out;
}

/**
 * Native <dialog>: the browser handles focus trapping, Esc, inert background
 * and returning focus when it closes.
 */
export function Dialog(props: {
  open: boolean;
  onClose: () => void;
  title: ComponentChildren;
  children: ComponentChildren;
  footer?: ComponentChildren;
  drawer?: boolean;
  labelId: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) d.close();
  }, [props.open]);

  return (
    <dialog
      ref={ref}
      class={props.drawer ? "drawer" : undefined}
      aria-labelledby={props.labelId}
      onClose={props.onClose}
      onClick={(e) => e.target === ref.current && props.onClose()}
    >
      {props.open && (
        <>
          <div class="dlg-head">
            <div id={props.labelId}>{props.title}</div>
            <button
              type="button"
              class="btn ghost icon"
              aria-label="Close"
              onClick={props.onClose}
            >
              <X size={16} />
            </button>
          </div>
          <div class="dlg-body">{props.children}</div>
          {props.footer && <div class="dlg-foot">{props.footer}</div>}
        </>
      )}
    </dialog>
  );
}

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  message: ComponentChildren;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onCancel}
      labelId="confirm-title"
      title={<h2>{props.title}</h2>}
      footer={
        <>
          <button type="button" class="btn" onClick={props.onCancel}>
            Cancel
          </button>
          <button
            type="button"
            class="btn danger"
            disabled={props.busy}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{props.message}</p>
      {props.error && (
        <p class="alert" role="alert">
          {props.error}
        </p>
      )}
    </Dialog>
  );
}
