import { useState } from "react";
import { CircleX, Info, TriangleAlert } from "lucide-react";
import type { Insight, Metrics } from "../api";
import { Card, Segmented } from "../components/ui";

const ICON = { error: CircleX, warning: TriangleAlert, info: Info };
const FILTERS = ["all", "error", "warning", "info"] as const;
const LABEL = {
  all: "All",
  error: "Errors",
  warning: "Warnings",
  info: "Info",
};

/** Inline `code` and **bold**, rendered as elements (never as HTML). */
function inline(text: string) {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/)
    .map((part, i) =>
      part.startsWith("`") ? (
        <code key={i}>{part.slice(1, -1)}</code>
      ) : part.startsWith("**") ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : (
        part
      ),
    );
}

/** The analyzer's small markdown subset: ### headings, lists, inline marks. */
function Detail({ text }: { text: string }) {
  return (
    <div class="detail">
      {text
        .split("\n")
        .map((line, i) =>
          line.startsWith("### ") ? (
            <h4 key={i}>{line.slice(4)}</h4>
          ) : line.trim() ? (
            <p key={i}>{inline(line)}</p>
          ) : null,
        )}
    </div>
  );
}

export function InsightRow({ insight }: { insight: Insight }) {
  const Icon = ICON[insight.type];
  return (
    <div class="insight">
      <Icon
        size={16}
        className={`t-${insight.type}`}
        aria-label={insight.type}
      />
      <div class="body">
        <div class="title">{insight.title}</div>
        <div class="muted">{insight.message}</div>
        {insight.action && <div class="action">{inline(insight.action)}</div>}
        {insight.detail && (
          <details>
            <summary>Details</summary>
            <Detail text={insight.detail} />
          </details>
        )}
      </div>
    </div>
  );
}

export function InsightsPage({ data }: { data: Metrics }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const list = data.insights.filter(
    (i) => filter === "all" || i.type === filter,
  );
  return (
    <Card
      title="Insights"
      right={
        <Segmented
          label="Severity"
          options={FILTERS}
          value={filter}
          onChange={setFilter}
          format={(f) =>
            `${LABEL[f]} ${f === "all" ? data.insights.length : data.insights.filter((i) => i.type === f).length}`
          }
        />
      }
    >
      <p class="faint" style={{ marginTop: 0 }}>
        Rule-based checks over the current metrics. They update with every
        refresh.
      </p>
      {list.length ? (
        list.map((i) => <InsightRow key={i.key} insight={i} />)
      ) : (
        <p class="muted">
          {data.insights.length
            ? "Nothing at this severity."
            : "No issues found. Checks run on every refresh."}
        </p>
      )}
    </Card>
  );
}
