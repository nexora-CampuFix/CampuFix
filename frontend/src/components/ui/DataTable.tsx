import type { ReactNode } from "react";

export interface DataTableColumn<Row> {
  key: string;
  header: string;
  render: (row: Row, index: number) => ReactNode;
  className?: string;
}

export interface DataTableProps<Row> {
  ariaLabel: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row, index: number) => string | number;
  emptyMessage: string;
  loadingMessage: string;
  loading?: boolean;
  actionsHeader?: string;
  renderRowActions?: (row: Row) => ReactNode;
  gridTemplateColumns?: string;
  className?: string;
}

export function DataTable<Row>({
  ariaLabel,
  columns,
  rows,
  getRowKey,
  emptyMessage,
  loadingMessage,
  loading = false,
  actionsHeader,
  renderRowActions,
  gridTemplateColumns,
  className = "",
}: DataTableProps<Row>) {
  const columnCount = columns.length + (renderRowActions ? 1 : 0);
  const columnLayout = gridTemplateColumns ?? `repeat(${columnCount}, minmax(0, 1fr))`;

  if (loading) {
    return <p className="requests-state" role="status">{loadingMessage}</p>;
  }

  if (rows.length === 0) {
    return <p className="requests-state" role="status">{emptyMessage}</p>;
  }

  return (
    <div
      className={`requests-table ui-data-table ${className}`.trim()}
      role="table"
      aria-label={ariaLabel}
      style={{ "--ui-data-table-columns": columnLayout } as React.CSSProperties}
    >
      <div className="requests-table__header" role="row">
        {columns.map((column) => (
          <span role="columnheader" key={column.key} className={column.className}>
            {column.header}
          </span>
        ))}
        {renderRowActions && (
          <span role="columnheader">{actionsHeader ?? "Actions"}</span>
        )}
      </div>
      {rows.map((row, index) => (
        <article className="requests-row" role="row" key={getRowKey(row, index)}>
          {columns.map((column) => (
            <div role="cell" key={column.key} className={column.className}>
              <span className="requests-mobile-label">{column.header}</span>
              {column.render(row, index)}
            </div>
          ))}
          {renderRowActions && <div role="cell">{renderRowActions(row)}</div>}
        </article>
      ))}
    </div>
  );
}
