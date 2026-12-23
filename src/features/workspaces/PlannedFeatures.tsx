import type { PlannedGroup } from './registry';

export function PlannedFeatures({ groups }: { groups: PlannedGroup[] }) {
  return groups.map(({ title, phase, items }) => (
    <section key={title}>
      <h3 className="font-medium">{title}</h3>
      <p className="text-[13px] text-muted">Planned for Phase {phase}</p>
      <ul className="mt-2 grid gap-1 border-l border-line pl-3 text-muted">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  ));
}
