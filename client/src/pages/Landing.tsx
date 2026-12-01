import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Check,
  FileText,
  Lock,
  Receipt,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';

const FEATURES = [
  {
    icon: FileText,
    title: 'Facturation conforme',
    text: 'Numérotation automatique, TVA, mentions légales françaises et PDF professionnel en un clic.',
  },
  {
    icon: Users,
    title: 'Clients centralisés',
    text: 'Fiche client, historique de facturation, total encaissé et montants restants en temps réel.',
  },
  {
    icon: Wallet,
    title: 'Paiements suivis',
    text: 'Chaque encaissement est confirmé et rattaché à une facture. Aucun montant déclaré à l’aveugle.',
  },
  {
    icon: Receipt,
    title: 'Dépenses & marges',
    text: 'Catégories, justificatifs et statistiques pour connaître votre vraie rentabilité.',
  },
  {
    icon: Zap,
    title: 'Relances automatiques',
    text: 'Détection des retards, préparation des relances et arrêt immédiat dès le paiement reçu.',
  },
  {
    icon: Sparkles,
    title: 'PayFlow AI',
    text: 'Analyses, prévisions de trésorerie et détection d’anomalies basées uniquement sur vos données.',
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-night-900 text-emerald-flow">
              <svg viewBox="0 0 32 32" className="h-5 w-5" fill="currentColor" aria-hidden>
                <path d="M8 24V8h9a5 5 0 0 1 0 10h-4v6z" />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">PayFlow</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-ink-soft md:flex">
            <a href="#fonctionnalites" className="hover:text-ink">Fonctionnalités</a>
            <Link to="/tarifs" className="hover:text-ink">Tarifs</Link>
            <a href="#securite" className="hover:text-ink">Sécurité</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link
              to="/connexion"
              className="rounded-xl px-3.5 py-2 text-sm font-medium text-ink hover:bg-mist"
            >
              Connexion
            </Link>
            <Link
              to="/inscription"
              className="rounded-xl bg-night-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-night-800"
            >
              Commencer
            </Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-night-900 text-white">
        <div className="pointer-events-none absolute -top-32 -right-24 h-96 w-96 rounded-full bg-emerald-flow/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-emerald-flow/10 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-5 py-16 sm:py-24 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium tracking-wide text-emerald-flow uppercase">
              <Sparkles size={13} /> Finance OS pour indépendants
            </span>
            <h1 className="mt-5 text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
              Your business.<br />Your money.<br />
              <span className="text-emerald-flow">Your flow.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-white/70">
              Facturez, encaissez et pilotez votre trésorerie depuis une seule plateforme. PayFlow relie vos
              factures, vos paiements et vos dépenses à vos vraies données financières.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/inscription"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-flow px-5 py-3 text-sm font-semibold text-night-900 transition hover:brightness-105"
              >
                Commencer gratuitement <ArrowRight size={16} />
              </Link>
              <Link
                to="/tarifs"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-medium text-white transition hover:bg-white/10"
              >
                Voir les tarifs
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/60">
              {['Sans carte bancaire', 'Données hébergées en Europe', 'Export PDF & CSV'].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check size={13} className="text-emerald-flow" /> {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative rounded-2xl bg-white p-5 text-ink shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] tracking-wide text-ink-soft uppercase">Solde prévisionnel</p>
                <p className="mt-1 text-2xl font-semibold">18 420,00 €</p>
              </div>
              <span className="rounded-full bg-emerald-soft px-2.5 py-1 text-[11px] font-semibold text-night-800">
                +12,4 %
              </span>
            </div>
            <div className="mt-5 flex h-28 items-end gap-1.5">
              {[38, 52, 44, 66, 58, 74, 68, 88, 79, 94, 86, 100].map((height, index) => (
                <div
                  key={index}
                  className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-flow/25 to-emerald-flow"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4 text-center">
              {[
                ['Encaissé', '12 940 €'],
                ['Impayé', '2 180 €'],
                ['Dépenses', '4 120 €'],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-[10px] tracking-wide text-ink-soft uppercase">{label}</p>
                  <p className="mt-0.5 text-sm font-semibold">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl bg-mist px-3.5 py-3 text-xs text-ink-soft">
              <span className="font-semibold text-ink">PayFlow AI</span> — 2 factures en retard détectées,
              relance recommandée.
            </div>
          </div>
        </div>
      </section>

      <section id="fonctionnalites" className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-widest text-emerald-flow uppercase">Plateforme</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Tout votre cycle financier, sans tableur
          </h2>
          <p className="mt-3 text-sm text-ink-soft">
            De la création de la facture au rapprochement des paiements, chaque module partage la même base de
            données.
          </p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="pf-card p-5 transition hover:-translate-y-0.5 hover:shadow-md">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-soft text-night-800">
                  <Icon size={19} />
                </span>
                <h3 className="mt-3.5 text-sm font-semibold text-ink">{feature.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{feature.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section id="securite" className="border-y border-line bg-mist">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-14 md:grid-cols-3">
          {[
            { icon: Lock, title: 'Cloisonnement des données', text: 'Chaque entreprise est isolée par des politiques RLS strictes côté base de données.' },
            { icon: BarChart3, title: 'Statistiques réelles', text: 'Aucune donnée fictive : tous les indicateurs sont calculés depuis vos écritures.' },
            { icon: Zap, title: 'Contrôles serveur', text: 'Les quotas et droits de votre abonnement sont vérifiés côté serveur, pas seulement dans l’interface.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title}>
                <Icon size={20} className="text-emerald-flow" />
                <h3 className="mt-3 text-sm font-semibold text-ink">{item.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{item.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-16 text-center">
        <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Reprenez le contrôle de votre trésorerie
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm text-ink-soft">
          Créez votre espace en moins d’une minute. Le plan gratuit permet de tester la facturation complète.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            to="/inscription"
            className="inline-flex items-center gap-2 rounded-xl bg-night-900 px-6 py-3 text-sm font-semibold text-white hover:bg-night-800"
          >
            Créer mon compte <ArrowRight size={16} />
          </Link>
          <Link
            to="/tarifs"
            className="inline-flex items-center gap-2 rounded-xl border border-line px-6 py-3 text-sm font-medium text-ink hover:bg-mist"
          >
            Comparer les offres
          </Link>
        </div>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-ink-soft sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} PayFlow — Your business. Your money. Your flow.</p>
          <div className="flex gap-5">
            <Link to="/tarifs" className="hover:text-ink">Tarifs</Link>
            <Link to="/connexion" className="hover:text-ink">Connexion</Link>
            <Link to="/inscription" className="hover:text-ink">Inscription</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
