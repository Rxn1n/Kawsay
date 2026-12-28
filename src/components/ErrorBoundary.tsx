import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';

import { describeError, isConnectionLost, reconnect } from '../db/resilience';
import { Button, Notice, Page } from './ui';

interface State {
  error: unknown;
  retrying: boolean;
}

/**
 * Evita la pantalla en blanco si una consulta falla al dibujar (por ejemplo,
 * cuando Safari corta la conexión con IndexedDB). Ofrece reintentar tras
 * reabrir la base de datos.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, retrying: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Kawsay: error de interfaz', error, info.componentStack);
  }

  private retry = async () => {
    this.setState({ retrying: true });
    if (isConnectionLost(this.state.error)) await reconnect().catch(() => undefined);
    this.setState({ error: null, retrying: false });
  };

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <Page>
        <div className="flex flex-col gap-4 pt-10">
          <h1 className="text-xl font-bold text-ink">Algo salió mal</h1>
          <Notice tone="error" text={describeError(this.state.error, 'Error inesperado.')} />
          <p className="text-sm text-muted">Si estabas guardando algo, revisa el diario antes de repetir la operación.</p>
          <Button label="Reintentar" loading={this.state.retrying} onClick={() => void this.retry()} />
          <Button label="Volver a Hoy" variant="secondary" onClick={() => {
            window.location.hash = '/';
            this.setState({ error: null, retrying: false });
          }} />
          <Button label="Recargar la app" variant="secondary" onClick={() => window.location.reload()} />
        </div>
      </Page>
    );
  }
}

/** Muestra un aviso con los errores no capturados (para que no fallen en silencio). */
export function GlobalErrorToast() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const show = (e: unknown) => {
      const text = describeError(e, '');
      // Ruido conocido de MediaPipe/TFLite que se registra como error.
      if (!text || /XNNPACK|TensorFlow Lite|ResizeObserver/i.test(text)) return;
      setMessage(text);
    };
    const onError = (ev: ErrorEvent) => show(ev.error ?? ev.message);
    const onRejection = (ev: PromiseRejectionEvent) => show(ev.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 10000);
    return () => clearTimeout(t);
  }, [message]);

  if (!message) return null;
  return (
    <div className="pt-safe fixed inset-x-0 top-0 z-50 px-4">
      <button type="button" onClick={() => setMessage(null)} className="tap mx-auto mt-2 block w-full max-w-xl text-left" aria-label="Cerrar aviso">
        <Notice tone="error" text={message} />
      </button>
    </div>
  );
}
