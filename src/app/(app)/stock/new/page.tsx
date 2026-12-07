import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { PageHeader, Card } from '@/components/ui';
import { InvoiceForm } from '@/components/InvoiceForm';
import { createInvoice, createInvoiceFromDraft } from '../actions';
import { InvoiceImport } from '@/components/InvoiceImport';

export default async function NewInvoice() {
  await requireUser('owner');
  const sup = (await db()`select distinct supplier from stock_invoices order by 1`).map((r: any) => r.supplier);
  return (<><PageHeader title="Add stock invoice" sub="Drop in the supplier's PDF and everything is read for you, or enter it by hand. Log pre-orders too, so money owed never comes out of the blue." />
    <Card title="From the supplier's PDF" className="mb-6"><InvoiceImport save={createInvoiceFromDraft} suppliers={sup} /></Card>
    <Card title="Or enter it by hand"><InvoiceForm action={createInvoice} suppliers={sup} isNew /></Card></>);
}
