import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Minus, Sparkles } from 'lucide-react';

type Value = boolean | string;

interface Row {
  group: string;
  label: string;
  free: Value;
  pro: Value;
  business: Value;
}

const ROWS: Row[] = [
  { group: 'Facturation', label: 'Factures créées', free: '1 au total', pro: 'Illimitées', business: 'Illimitées' },
  { group: 'Facturation', label: 'Clients', free: '1 maximum', pro: 'Illimités', business: 'Illimités' },
  { group: 'Facturation', label: 'Modifications de facture', free: '1 au total', pro: 'Illimitées', business: 'Illimitées' },
  { group: 'Facturation', label: 'Numérotation automatique', free: true, pro: true, business: true },
  { group: 'Facturation', label: 'Calcul automatique des taxes', free: true, pro: true, business: true },
  { group: 'Facturation', label: 'Mentions légales françaises', free: true, pro: true, business: true },
  { group: 'Facturation', label: 'Personnalisation des factures', free: false, pro: true, business: true },
  { group: 'Facturation', label: 'Génération PDF', free: '1 téléchargement', pro: true, business: true },
  { group: 'Facturation', label: 'Export CSV', free: false, pro: true, business: true },

  { group: 'Trésorerie', label: 'Dépenses', free: '1 au total', pro: 'Illimitées', business: 'Illimitées' },
  { group: 'Trésorerie', label: 'Transactions', free: '3 maximum', pro: 'Illimitées', business: 'Illimitées' },
  { group: 'Trésorerie', label: 'Gestion avancée des dépenses', free: false, pro: true, business: true },
  { group: 'Trésorerie', label: 'Graphiques financiers avancés', free: false, pro: true, business: true },
  { group: 'Trésorerie', label: 'Prévisions de trésorerie', free: false, pro: 'Classiques', business: 'Avancées par IA' },
  { group: 'Trésorerie', label: 'Rapports financiers', free: false, pro: 'Complets', business: 'Automatiques' },
  { group: 'Trésorerie', label: 'Historique détaillé', free: '7 jours', pro: 'Complet', business: 'Complet' },

  { group: 'Automatisation & IA', label: 'Relances automatiques par e-mail', free: false, pro: true, business: true },
  { group: 'Automatisation & IA', label: 'Détection des factures impayées', free: false, pro: true, business: true },
  { group: 'Automatisation & IA', label: 'Assistant financier IA', free: false, pro: false, business: true },
  { group: 'Automatisation & IA', label: 'Analyses financières par IA', free: false, pro: false, business: true },
  { group: 'Automatisation & IA', label: 'Détection intelligente des anomalies', free: false, pro: false, business: true },
  { group: 'Automatisation & IA', label: 'Suggestions de rentabilité', free: false, pro: false, business: true },
  { group: 'Automatisation & IA', label: 'Génération intelligente de relances', free: false, pro: false, business: true },
  { group: 'Automatisation & IA', label: 'Automatisations avancées', free: false, pro: false, business: true },

  { group: 'Entreprise & équipe', label: 'Entreprises', free: '1 maximum', pro: '1 maximum', business: 'Plusieurs' },
  { group: 'Entreprise & équipe', label: 'Utilisateurs', free: '1 maximum', pro: '1 utilisateur', business: 'Multi-utilisateurs' },
  { group: 'Entreprise & équipe', label: 'Rôles et permissions', free: false, pro: false, business: true },
  { group: 'Entreprise & équipe', label: 'Tableau de bord personnalisable', free: false, pro: false, business: true },
  { group: 'Entreprise & équipe', label: 'Notifications', free: false, pro: true, business: true },

  { group: 'Sécurité', label: 'Appareils autorisés', free: '1', pro: '3', business: '10' },
  { group: 'Sécurité', label: 'Sessions simultanées', free: '1', pro: '2', business: '5' },
  { group: 'Sécurité', label: 'Déconnexion à distance', free: false, pro: true, business: true },
  { group: 'Sécurité', label: 'Historique des connexions', free: false, pro: false, business: true },
  { group: 'Sécurité', label: 'Alertes de nouvelle connexion', free: false, pro: false, business: true },
  { group: 'Sécurité', label: 'Déconnexion de tous les appareils', free: false, pro: true, business: true },

  { group: 'Support', label: 'Assistance', free: 'Communauté', pro: 'Prioritaire', business: 'VIP' },
];

const PLANS = [
  {
    id: 'free',
    name: 'FREE',
    price: '0 €',
    tagline: 'Découverte',
    badge: null as string | null,
    cta: 'Commencer gratuitement',
    to: '/inscription?plan=free',
    highlights: ['1 facture au total', '1 client', '1 dépense', 'PDF unique', 'Historique 7 jours'],
  },
  {
    id: 'pro',
    name: 'PRO',
    price: '20,99 €',
    tagline: 'Pour les indépendants actifs',
    badge: 'POPULAIRE',
    cta: 'Choisir PRO',
    to: '/inscription?plan=pro',
    highlights: ['Factures illimitées', 'Relances automatiques', 'Export PDF & CSV', 'Graphiques avancés', '3 appareils'],
  },
  {
    id: 'business',
    name: 'BUSINESS MAX',
    price: '30,99 €',
    tagline: 'Pour les équipes',
    badge: 'LE PLUS COMPLET',
    cta: 'Choisir BUSINESS MAX',
    to: '/inscription?plan=business',
    highlights: ['Assistant IA complet', 'Multi-utilisateurs', 'Rôles & permissions', 'Rapports automatiques', '10 appareils'],
  },
];

const FAQ = [
  {
    q: 'Les quotas du plan FREE se réinitialisent-ils chaque mois ?',
    a: 'Non. Les quotas FREE (1 facture, 1 client, 1 dépense, 3 transactions, 1 PDF, 1 modification) sont cumulés sur toute la durée du compte et ne se réinitialisent jamais. Vos données déjà enregistrées restent accessibles, mais la création est bloquée.',
  },
  {
    q: 'Puis-je changer d’offre à tout moment ?',
    a: 'Oui. Le passage en PRO ou BUSINESS MAX est immédiat et débloque les fonctionnalités correspondantes dès la confirmation du paiement. Une annulation conserve l’accès jusqu’à la fin de la période payée.',
  },
  {
    q: 'PayFlow utilise-t-il mes données pour l’IA ?',
    a: 'L’assistant IA (BUSINESS MAX) s’appuie exclusivement sur les données financières de votre entreprise et ne génère jamais de montants inventés. Sans clé IA configurée, PayFlow produit des analyses déterministes calculées depuis vos écritures.',
  },
  {
    q: 'Mes factures sont-elles conformes à la réglementation française ?',
    a: 'Les factures incluent les mentions obligatoires : identité des parties, numéro séquentiel, dates, désignation, quantités, prix unitaires, taux et montant de TVA, total HT/TTC, conditions de règlement et pénalités de retard.',
  },
  {
    q: 'Comment fonctionne la limite d’appareils ?',
    a: 'Le nombre d’appareils et de sessions simultanées est contrôlé côté serveur. Un changement ordinaire d’adresse IP ou de navigateur ne bloque pas votre compte : seuls les appareils réellement distincts sont comptés.',
  },
];

function Cell({ value }: { value: Value }) {
  if (value === true) {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-soft text-night-800">
        <Check size={13} strokeWidth={3} />
      </span>
    );
  }
  if (value === false) {
    return <Minus size={16} className="text-slate-300" />;
  }
  return <span className="text-xs font-medium text-ink">{value}</span>;
}

export default function Pricing() {
  const [open, setOpen] = useState<number | null>(0);
  const groups = Array.from(new Set(ROWS.map((row) => row.group)));

  return (
    <div className="min-h-screen bg-mist">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-night-900 text-emerald-flow">
              <svg viewBox="0 0 32 32" className="h-5 w-5" fill="currentColor" aria-hidden>
                <path d="M8 24V8h9a5 5 0 0 1 0 10h-4v6z" />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">PayFlow</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/connexion" className="rounded-xl px-3.5 py-2 text-sm font-medium text-ink hover:bg-mist">
              Connexion
            </Link>
            <Link
              to="/inscription"
              className="rounded-xl bg-night-900 px-4 py-2 text-sm font-medium text-white hover:bg-night-800"
            >
              Commencer
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pt-14 pb-8 text-center">
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[11px] font-semibold tracking-wide text-night-800 uppercase ring-1 ring-line">
          <Sparkles size={12} /> Tarifs transparents
        </span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Une offre pour chaque étape
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm text-ink-soft">
          Commencez gratuitement, passez à PRO quand votre activité décolle, et débloquez l’IA complète avec
          BUSINESS MAX. Sans engagement.
        </p>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-5 pb-12 lg:grid-cols-3">
        {PLANS.map((plan) => {
          const featured = plan.id === 'pro';
          return (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl p-6 ${
                featured
                  ? 'bg-night-900 text-white shadow-xl ring-2 ring-emerald-flow'
                  : 'bg-white text-ink ring-1 ring-line'
              }`}
            >
              {plan.badge ? (
                <span
                  className={`absolute -top-3 left-6 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ${
                    featured ? 'bg-emerald-flow text-night-900' : 'bg-night-900 text-white'
                  }`}
                >
                  {plan.badge}
                </span>
              ) : null}
              <p className={`text-xs font-bold tracking-widest ${featured ? 'text-emerald-flow' : 'text-ink-soft'}`}>
                {plan.name}
              </p>
              <div className="mt-3 flex items-end gap-1">
                <span className="text-3xl font-semibold tracking-tight">{plan.price}</span>
                <span className={`pb-1 text-xs ${featured ? 'text-white/60' : 'text-ink-soft'}`}>/mois</span>
              </div>
              <p className={`mt-1 text-xs ${featured ? 'text-white/60' : 'text-ink-soft'}`}>{plan.tagline}</p>
              <ul className="mt-5 flex-1 space-y-2.5">
                {plan.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-[13px]">
                    <Check size={15} className={`mt-0.5 shrink-0 ${featured ? 'text-emerald-flow' : 'text-emerald-flow'}`} />
                    <span className={featured ? 'text-white/85' : 'text-ink'}>{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                to={plan.to}
                className={`mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
                  featured
                    ? 'bg-emerald-flow text-night-900 hover:brightness-105'
                    : 'bg-night-900 text-white hover:bg-night-800'
                }`}
              >
                {plan.cta} <ArrowRight size={15} />
              </Link>
            </div>
          );
        })}
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-14">
        <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-line">
          <div className="pf-scroll overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-mist/70">
                  <th className="px-4 py-3.5 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                    Fonctionnalités
                  </th>
                  <th className="px-4 py-3.5 text-center text-xs font-semibold text-ink">
                    FREE<span className="mt-0.5 block text-[11px] font-normal text-ink-soft">0 €</span>
                  </th>
                  <th className="px-4 py-3.5 text-center text-xs font-semibold text-ink">
                    PRO<span className="mt-0.5 block text-[11px] font-normal text-ink-soft">20,99 €</span>
                  </th>
                  <th className="px-4 py-3.5 text-center text-xs font-semibold text-ink">
                    BUSINESS MAX<span className="mt-0.5 block text-[11px] font-normal text-ink-soft">30,99 €</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <>
                    <tr key={group} className="bg-mist/40">
                      <td colSpan={4} className="px-4 py-2 text-[11px] font-bold tracking-wide text-ink-soft uppercase">
                        {group}
                      </td>
                    </tr>
                    {ROWS.filter((row) => row.group === group).map((row) => (
                      <tr key={`${group}-${row.label}`} className="border-t border-line/70">
                        <td className="px-4 py-2.5 text-[13px] text-ink">{row.label}</td>
                        <td className="px-4 py-2.5 text-center"><Cell value={row.free} /></td>
                        <td className="bg-emerald-soft/25 px-4 py-2.5 text-center"><Cell value={row.pro} /></td>
                        <td className="px-4 py-2.5 text-center"><Cell value={row.business} /></td>
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-16">
        <h2 className="mb-5 text-center text-xl font-semibold tracking-tight text-ink">Questions fréquentes</h2>
        <div className="space-y-2.5">
          {FAQ.map((item, index) => (
            <div key={item.q} className="rounded-xl bg-white ring-1 ring-line">
              <button
                onClick={() => setOpen(open === index ? null : index)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
              >
                <span className="text-[13px] font-semibold text-ink">{item.q}</span>
                <ChevronDown
                  size={16}
                  className={`shrink-0 text-ink-soft transition ${open === index ? 'rotate-180' : ''}`}
                />
              </button>
              {open === index ? (
                <p className="px-4 pb-4 text-[13px] leading-relaxed text-ink-soft">{item.a}</p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-7 text-xs text-ink-soft sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} PayFlow — Your business. Your money. Your flow.</p>
          <div className="flex gap-5">
            <Link to="/" className="hover:text-ink">Accueil</Link>
            <Link to="/connexion" className="hover:text-ink">Connexion</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
