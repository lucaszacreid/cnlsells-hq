import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { PageHeader, Card } from '@/components/ui';
import { InvoiceForm } from '@/components/InvoiceForm';
import { createInvoice } from '../actions';

export default async function NewInvoice() {
  await requireUser('owner');
  const sup = (await db()`select distinct supplier from stock_invoices order by 1`).map((r: any) => r.supplier);
  return (<><PageHeader title="Add stock invoice" sub="Log stock the moment you order it, including pre-orders, so the money owed never comes out of the blue. You can attach the invoice after saving." />
    <Card><InvoiceForm action={createInvoice} suppliers={sup} isNew /></Card></>);
}
