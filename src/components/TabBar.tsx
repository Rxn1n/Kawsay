import { navigate } from '../router';
import { Icon, type IconName } from './Icon';

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: '/', label: 'Hoy', icon: 'home' },
  { path: '/body', label: 'Cuerpo', icon: 'body' },
  { path: '/settings', label: 'Ajustes', icon: 'settings' },
];

function TabButton({ tab, active }: { tab: (typeof TABS)[number]; active: boolean }) {
  return (
    <button
      type="button"
      onClick={() => navigate(tab.path, { replace: true })}
      aria-current={active ? 'page' : undefined}
      className={`tap flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${active ? 'text-accent' : 'text-muted'}`}
    >
      <Icon name={tab.icon} size={24} />
      {tab.label}
    </button>
  );
}

/** Barra inferior con botón central para registrar comida. */
export function TabBar({ current }: { current: string }) {
  const [home, body, settings] = TABS as [(typeof TABS)[number], (typeof TABS)[number], (typeof TABS)[number]];
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-card/85 backdrop-blur-xl" aria-label="Secciones">
      <div className="mx-auto flex max-w-xl items-end">
        <TabButton tab={home} active={current === home.path} />
        <button
          type="button"
          onClick={() => navigate('/food/search')}
          className="tap flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted"
        >
          <Icon name="search" size={24} />
          Buscar
        </button>
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={() => navigate('/food/photo')}
            aria-label="Escanear comida con la cámara"
            className="tap -mt-6 flex h-16 w-16 items-center justify-center rounded-full bg-accent text-accent-ink shadow-xl shadow-accent/30 ring-4 ring-bg transition-transform active:scale-95"
          >
            <Icon name="camera" size={28} />
          </button>
        </div>
        <TabButton tab={body} active={current === body.path} />
        <TabButton tab={settings} active={current === settings.path} />
      </div>
    </nav>
  );
}
