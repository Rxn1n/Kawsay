import { navigate } from '../router';
import { Icon, type IconName } from './Icon';

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: '/', label: 'Inicio', icon: 'home' },
  { path: '/body', label: 'Cuerpo', icon: 'body' },
  { path: '/settings', label: 'Ajustes', icon: 'settings' },
];

export function TabBar({ current }: { current: string }) {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur" aria-label="Secciones">
      <div className="mx-auto flex max-w-xl">
        {TABS.map((t) => {
          const active = current === t.path;
          return (
            <button
              key={t.path}
              type="button"
              onClick={() => navigate(t.path, { replace: true })}
              aria-current={active ? 'page' : undefined}
              className={`tap flex flex-1 flex-col items-center gap-0.5 py-2 text-xs ${active ? 'text-accent' : 'text-muted'}`}
            >
              <Icon name={t.icon} size={24} />
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
