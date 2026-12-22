import {
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  type ColumnDef,
  type RowData,
} from "@tanstack/react-table";

/**
 * What the three admin tables use of TanStack Table: sorting and paging. Filtering is done by
 * each table's controller hook before the rows arrive. Table 9 includes nothing it is not
 * given here, so a feature missing from this list is missing from the table.
 */
export const adminTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
});

export type AdminColumnDef<TData extends RowData> = ColumnDef<typeof adminTableFeatures, TData>;
