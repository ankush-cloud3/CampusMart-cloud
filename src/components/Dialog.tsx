import { ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function Dialog({ title, close, children }: { title:string; close:() => void; children:ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return createPortal(<dialog ref={ref} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto overscroll-contain rounded-2xl border border-line bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/45">
    <div>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-paper px-5 py-3 sm:px-6">
        <h2 id={titleId} className="font-display text-2xl">{title}</h2>
        <button type="button" onClick={close} aria-label="Close dialog" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted hover:bg-cream">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="p-5 sm:p-6">{children}</div>
    </div>
  </dialog>,document.body);
}
