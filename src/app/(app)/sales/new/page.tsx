import { requireUser } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { StreamForm } from '@/components/StreamForm';
import { createStream } from '../actions';

export default async function NewStream() {
  await requireUser('owner');
  return (<><PageHeader title="New stream" sub="Record a live auction. Tip: Pick & Pack can create this for you from the label PDF." />
    <Card><StreamForm action={createStream} /></Card></>);
}
