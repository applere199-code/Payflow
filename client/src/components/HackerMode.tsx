import { Terminal, X } from 'lucide-react';
import { useDemo } from '../lib/demo';

/** Overlay « mode hacker », ouvert par la séquence clavier t puis u. */
export function HackerMode() {
  const demo = useDemo();
  if (!demo.panelOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-night-950/80 p-4 backdrop-blur-sm"
      onClick={demo.closePanel}
      role="presentation"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Mode hacker"
        className="w-full max-w-md rounded-2xl border border-emerald-flow/30 bg-night-900 p-5 font-mono text-emerald-flow shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[11px] tracking-widest uppercase">
            <Terminal size={14} /> ~/payflow --hacker-mode
          </span>
          <button onClick={demo.closePanel} aria-label="Fermer" className="rounded-lg p-1 hover:bg-white/10">
            <X size={16} />
          </button>
        </div>

        <h2 className="mt-4 text-lg font-bold tracking-tight text-white">MODE HACKER</h2>
        <p className="mt-2 text-[12px] leading-relaxed text-white/60">
          Séquence <span className="text-emerald-flow">t</span> puis{' '}
          <span className="text-emerald-flow">u</span> détectée. Choisissez l’offre à prévisualiser dans
          l’interface.
        </p>

        <div className="mt-4 space-y-2">
          <button
            onClick={() => demo.activate('pro')}
            className="w-full rounded-xl border border-emerald-flow/40 bg-emerald-flow/10 px-3 py-2.5 text-left text-[13px] font-semibold text-white transition hover:bg-emerald-flow/20"
          >
            Activer PRO
            <span className="block text-[11px] font-normal text-white/50">20,99 €/mois — aperçu</span>
          </button>
          <button
            onClick={() => demo.activate('business')}
            className="w-full rounded-xl border border-emerald-flow/40 bg-emerald-flow/40 px-3 py-2.5 text-left text-[13px] font-semibold text-night-900 transition hover:bg-emerald-flow/60"
          >
            Activer BUSINESS MAX
            <span className="block text-[11px] font-normal text-night-900/70">30,99 €/mois — aperçu</span>
          </button>
          {demo.preview ? (
            <button
              onClick={demo.exit}
              className="w-full rounded-xl border border-white/15 px-3 py-2 text-[12px] font-semibold text-white/70 transition hover:bg-white/10"
            >
              Quitter le mode hacker
            </button>
          ) : null}
        </div>

        <p className="mt-4 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/40">
          Aperçu local : aucune facturation, aucun déblocage côté serveur. Les quotas et autorisations
          réels restent appliqués. Pour un déblocage réel sur votre instance, définissez{' '}
          <span className="text-white/70">PLAN_OVERRIDE=pro</span> ou{' '}
          <span className="text-white/70">business</span> dans Settings → Environment variables.
        </p>
      </div>
    </div>
  );
}
