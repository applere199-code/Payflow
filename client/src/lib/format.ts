export function money(value: number | null | undefined, currency = 'EUR'): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function compactMoney(value: number | null | undefined, currency = 'EUR'): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    notation: Math.abs(amount) >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function dateLabel(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

export function dateTimeLabel(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 31) return `il y a ${days} j`;
  return dateLabel(iso);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function initials(name: string | null | undefined): string {
  if (!name) return 'PF';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function percent(value: number | null | undefined, digits = 1): string {
  return `${Number(value ?? 0).toFixed(digits)} %`;
}

export const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  draft: { label: 'Brouillon', className: 'bg-slate-100 text-slate-600 ring-slate-200' },
  sent: { label: 'Envoyée', className: 'bg-sky-50 text-sky-700 ring-sky-200' },
  paid: { label: 'Payée', className: 'bg-emerald-soft text-night-800 ring-emerald-flow/40' },
  overdue: { label: 'En retard', className: 'bg-rose-50 text-rose-700 ring-rose-200' },
  canceled: { label: 'Annulée', className: 'bg-slate-100 text-slate-500 ring-slate-200' },
  pending: { label: 'En attente', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  confirmed: { label: 'Confirmé', className: 'bg-emerald-soft text-night-800 ring-emerald-flow/40' },
  failed: { label: 'Échoué', className: 'bg-rose-50 text-rose-700 ring-rose-200' },
  scheduled: { label: 'Programmée', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  active: { label: 'Actif', className: 'bg-emerald-soft text-night-800 ring-emerald-flow/40' },
  trialing: { label: 'Essai', className: 'bg-sky-50 text-sky-700 ring-sky-200' },
  past_due: { label: 'Impayé', className: 'bg-rose-50 text-rose-700 ring-rose-200' },
};
