import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { MoreHorizontal, Plus, ShoppingCart } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { formatCurrency } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { toast } from '@/components/ui/toaster';
import { useCan } from '@/features/auth/use-can';
import type { RouterOutputs } from '@/features/auth/auth-types';
import { ProductForm } from './product-form';
import { AdjustStockDialog } from './adjust-stock-dialog';
import { SellProductDialog } from './sell-product-dialog';

type Product = RouterOutputs['inventory']['products']['list'][number];

export function InventoryPage() {
  const can = useCan();
  const utils = trpc.useUtils();
  const canManage = can('product:create') || can('product:update');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | undefined>(undefined);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [toDeactivate, setToDeactivate] = useState<Product | null>(null);
  const [sellOpen, setSellOpen] = useState(false);

  const { data, isLoading, error } = trpc.inventory.products.list.useQuery();
  // Carga directa por URL con el módulo apagado: el servidor responde PRECONDITION_FAILED.
  // En vez de una tabla vacía confusa, se muestra un aviso claro (defensa en profundidad:
  // el nav ya oculta el enlace y el guard de ruta redirige cuando el cache está poblado).
  const moduleOff = error?.data?.code === 'PRECONDITION_FAILED';

  const removeMutation = trpc.inventory.products.remove.useMutation({
    onSuccess: async () => {
      await utils.inventory.products.list.invalidate();
      toast.success('Producto desactivado.');
      setToDeactivate(null);
    },
    onError: (error) => {
      toast.error(error.message);
      setToDeactivate(null);
    },
  });

  const openCreate = () => {
    setEditing(undefined);
    setFormOpen(true);
  };

  const columns: ColumnDef<Product>[] = [
    { accessorKey: 'name', header: 'Producto' },
    {
      accessorKey: 'price',
      header: 'Precio',
      cell: (c) => formatCurrency(c.row.original.price),
    },
    {
      accessorKey: 'stock',
      header: 'Stock',
      cell: (c) => (
        <span className="flex items-center gap-2">
          <span aria-label={`Stock de ${c.row.original.name}`}>{c.row.original.stock}</span>
          {c.row.original.lowStock && <Badge variant="warning">Stock bajo</Badge>}
        </span>
      ),
    },
    {
      accessorKey: 'isActive',
      header: 'Estado',
      cell: (c) =>
        c.row.original.isActive ? (
          <Badge variant="success">Activo</Badge>
        ) : (
          <Badge variant="muted">Inactivo</Badge>
        ),
    },
    ...(canManage
      ? [
          {
            id: 'actions',
            header: '',
            cell: ({ row }: { row: { original: Product } }) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" aria-label={`Acciones de ${row.original.name}`}>
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {can('product:update') && (
                    <>
                      <DropdownMenuItem
                        onSelect={() => {
                          setEditing(row.original);
                          setFormOpen(true);
                        }}
                      >
                        Editar
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setAdjusting(row.original)}>
                        Ajustar stock
                      </DropdownMenuItem>
                    </>
                  )}
                  {can('product:delete') && row.original.isActive && (
                    <DropdownMenuItem destructive onSelect={() => setToDeactivate(row.original)}>
                      Desactivar
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Inventario"
        description="Catálogo de productos, stock y ventas en caja."
        actions={
          <div className="flex gap-2">
            {can('product:sell') && (
              <Button variant="outline" onClick={() => setSellOpen(true)}>
                <ShoppingCart className="h-4 w-4" aria-hidden />
                Vender
              </Button>
            )}
            {can('product:create') && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden />
                Nuevo producto
              </Button>
            )}
          </div>
        }
      />

      {moduleOff ? (
        <p
          role="alert"
          className="rounded-md border border-[var(--color-border)] p-6 text-center text-sm text-[var(--color-muted-foreground)]"
        >
          El módulo Inventario no está activo para este negocio. Actívalo en Configuración.
        </p>
      ) : (
        <DataTable
          columns={columns}
          data={data ?? []}
          isLoading={isLoading}
          caption="Catálogo de productos"
          emptyMessage="Aún no hay productos. Crea el primero."
        />
      )}

      <ProductForm open={formOpen} onOpenChange={setFormOpen} product={editing} />
      <AdjustStockDialog
        product={adjusting}
        open={adjusting != null}
        onOpenChange={(open) => !open && setAdjusting(null)}
      />
      <SellProductDialog open={sellOpen} onOpenChange={setSellOpen} />

      <AlertDialog
        open={toDeactivate != null}
        onOpenChange={(open) => !open && setToDeactivate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar el producto?</AlertDialogTitle>
            <AlertDialogDescription>
              «{toDeactivate?.name}» dejará de estar disponible para vender. Se preserva su
              historial de ventas; puedes reactivarlo editándolo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => toDeactivate && removeMutation.mutate({ id: toDeactivate.id })}
            >
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
