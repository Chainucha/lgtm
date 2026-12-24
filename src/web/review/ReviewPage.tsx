import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs.tsx';
import { type Review, useKept, useReview } from '../api.ts';
import { ALERT_TEXT } from '../words.ts';
import { Decide } from './Decide.tsx';
import { More } from './More.tsx';
import { Scan } from './Scan.tsx';
import { Tour } from './Tour.tsx';

function Head({ review }: { review: Review }) {
  const { site } = review;
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-2xl font-bold break-words">{review.title}</h1>
        <p className="text-soft">{review.project}, task {review.id}</p>
        <p className={`break-words ${ALERT_TEXT[review.alert]}`}>{review.now}</p>
      </div>
      <ol aria-label="Steps" className="flex flex-wrap gap-x-5 gap-y-1">
        {review.steps.map((step) => (
          <li key={step.name} aria-current={step.state === 'now' ? 'step' : undefined} className={step.state === 'now' ? 'font-bold' : 'text-soft'}>
            {step.name}{step.state === 'past' && ' ✓'}
          </li>
        ))}
      </ol>
      {site && (
        <p className="text-soft">
          {site.running
            ? <a href={site.address} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">Open this task’s site, {site.address}</a>
            : <>This task’s site is not running. Start it in <span className="break-all">{review.folder}</span> with <code className="font-mono text-text">{site.start}</code></>}
        </p>
      )}
      {review.overlaps.map((overlap) => (
        <p key={overlap.task} className="text-amber">
          Task {overlap.task}, {overlap.title}, changes the same lines in {overlap.files.join(', ')}. Merge one of them first.
        </p>
      ))}
    </div>
  );
}

export function ReviewPage({ id, changedAt }: { id: number; changedAt: number | undefined }) {
  const { review, problem, load } = useReview(id, changedAt);
  const [layout, setLayout] = useKept<string>('layout', 'scan');
  // What you looked at belongs to one version of the code. A new version starts at zero.
  const [seen, setSeen] = useKept<string[]>(`seen.${id}.${review?.version ?? ''}`, []);
  if (!review) return <main className="p-6">{problem ? <p role="alert" className="text-red">{problem}</p> : <p className="text-soft">Loading</p>}</main>;

  const parts = { review, seen, see: (one: string) => !seen.includes(one) && setSeen([...seen, one]), reload: load };
  return (
    <>
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-6">
        {problem && <p role="alert" className="text-red">{problem}</p>}
        <Head review={review} />
        <Tabs value={layout} onValueChange={setLayout} className="gap-5">
          <TabsList aria-label="Layout">
            <TabsTrigger value="scan">Scan</TabsTrigger>
            <TabsTrigger value="tour">Quick tour</TabsTrigger>
          </TabsList>
          <TabsContent value="scan"><Scan {...parts} /></TabsContent>
          <TabsContent value="tour"><Tour {...parts} /></TabsContent>
        </Tabs>
        <More review={review} reload={load} />
      </main>
      <Decide review={review} seen={seen} reload={load} />
    </>
  );
}
