import type { TaskLine } from './api.ts';
import { ALERT_TEXT } from './words.ts';

const ORDER = { red: 0, amber: 1, grey: 2 };

function Group({ title, tasks }: { title: string; tasks: TaskLine[] }) {
  if (!tasks.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-medium text-soft">{title}</h2>
      <ul className="space-y-2">
        {tasks.map((task) => (
          <li key={task.id}>
            <a href={`#/task/${task.id}`} className="block rounded-md border border-faint bg-panel px-4 py-3 hover:border-line focus-visible:outline-2 focus-visible:outline-ring">
              <span className="font-medium">{task.title}</span>
              <span className="ml-3 text-soft">{task.project}, task {task.id}</span>
              <span className={`mt-1 block break-words ${ALERT_TEXT[task.alert]}`}>{task.now}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TaskList({ tasks }: { tasks: TaskLine[] | null }) {
  if (!tasks) return <main className="p-6 text-soft">Loading</main>;
  const open = tasks.filter((task) => task.open).sort((a, b) => ORDER[a.alert] - ORDER[b.alert] || a.id - b.id);
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-6">
      <h1 className="sr-only">Tasks</h1>
      {tasks.length === 0 && <p className="text-soft">No tasks yet. Talk the work through with Claude in Orca, then type /lgtm.</p>}
      <Group title="Needs you" tasks={open.filter((task) => task.alert !== 'grey')} />
      <Group title="At work" tasks={open.filter((task) => task.alert === 'grey')} />
      <Group title="Ended" tasks={tasks.filter((task) => !task.open)} />
    </main>
  );
}
