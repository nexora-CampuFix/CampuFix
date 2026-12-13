import { memo, useMemo, type CSSProperties, type ReactNode } from "react";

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

interface DataTableRowProps<Row> {
  row: Row;
  index: number;
  columns: readonly DataTableColumn<Row>[];
  renderRowActions?: (row: Row) => ReactNode;
}

function DataTableRowInner<Row>({
  row,
  index,
  columns,
  renderRowActions,
}: DataTableRowProps<Row>) {
  return (
    <article className="requests-row" role="row">
      {columns.map((column) => (
        <div role="cell" key={column.key} className={column.className}>
          <span className="requests-mobile-label">{column.header}</span>
          {column.render(row, index)}
        </div>
      ))}
      {renderRowActions && <div role="cell">{renderRowActions(row)}</div>}
    </article>
  );
}

const DataTableRow = memo(DataTableRowInner) as typeof DataTableRowInner;

function DataTableInner<Row>({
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
  const tableStyle = useMemo<CSSProperties>(
    () => ({ "--ui-data-table-columns": columnLayout }) as CSSProperties,
    [columnLayout],
  );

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
      style={tableStyle}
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
        <DataTableRow
          key={getRowKey(row, index)}
          row={row}
          index={index}
          columns={columns}
          renderRowActions={renderRowActions}
        />
      ))}
    </div>
  );
}

export const DataTable = memo(DataTableInner) as typeof DataTableInner;
