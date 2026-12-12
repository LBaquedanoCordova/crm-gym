import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from './data-table';

interface Row {
  id: string;
  name: string;
}

const columns: ColumnDef<Row, unknown>[] = [
  { id: 'name', header: 'Nombre', accessorFn: (row) => row.name, enableSorting: false },
];
const data: Row[] = [{ id: '1', name: 'Ana Vega' }];

describe('DataTable (accesibilidad de filas clicables)', () => {
  it('expone cada fila clicable como botón con nombre accesible', () => {
    render(
      <DataTable
        columns={columns}
        data={data}
        caption="Tabla"
        onRowClick={() => {}}
        getRowLabel={(row) => `Ver ${row.name}`}
      />,
    );
    expect(screen.getByRole('button', { name: 'Ver Ana Vega' })).toBeInTheDocument();
  });

  it('activa onRowClick con Enter desde el teclado', async () => {
    const onRowClick = vi.fn();
    const user = userEvent.setup();
    render(
      <DataTable
        columns={columns}
        data={data}
        caption="Tabla"
        onRowClick={onRowClick}
        getRowLabel={(row) => `Ver ${row.name}`}
      />,
    );
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
  });
});
