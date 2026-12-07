import { requireUser } from '@/lib/auth';
import { PageHeader } from '@/components/ui';
import { PickPackFrame } from '@/components/PickPackFrame';
import { saveStreamFromPickPack } from '../sales/actions';

export default async function PickPack() {
  const u = await requireUser();
  return (
    <>
      <PageHeader title="Pick & Pack" sub="Drop in the label PDF after a stream to get sorted, numbered labels and a sort sheet. Press 'Save this stream to Sales' to log the sales in your accounts." />
      <PickPackFrame save={saveStreamFromPickPack} canSave={u.role === 'owner'} />
    </>
  );
}
