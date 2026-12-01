import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, RefreshCw, Send, Sparkles, Trash2, Wand2, Zap } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateLabel, dateTimeLabel, money } from '../lib/format';

interface Reminder {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  clientEmail: string | null;
  level: number;
  status: string;
  subject: string;
  message: string;
  sentAt: string | null;
  error: string | null;
  createdAt: string;
  amount: number;
  dueDate: string;
  invoiceStatus: string;
}

interface Candidate {
  id: string;
  number: string;
  clientName: string;
  remaining: number;
  status: string;
  reminderLevel: number;
  clientEmail: string | null;
  daysLate: number;
}

export default function Automations() {
  const { hasFeature } = useAuth();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [emailReady, setEmailReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [draftFor, setDraftFor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<{
        reminders: Reminder[];
        candidates: Candidate[];
        capabilities: { email: boolean; reminders: boolean };
      }>('/api/reminders');
      setReminders(result.reminders ?? []);
      setCandidates(result.candidates ?? []);
      setEmailReady(Boolean(result.capabilities?.email));
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const prepare = async (invoiceId: string) => {
    setBusy(invoiceId);
    setError('');
    setNotice('');
    try {
      const result = await api<{ reminder?: { id: string; message: string } }>('/api/reminders', {
        body: { invoiceId },
      });
      setNotice('Relance préparée : vérifiez le message avant tout envoi.');
      if (result.reminder) {
        setDraftFor(result.reminder.id);
        setDraft(result.reminder.message);
      }
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const generateAll = async () => {
    setBusy('generate');
    setError('');
    setNotice('');
    try {
      const result = await api<{ created?: number }>('/api/reminders/generate', { body: {} });
      setNotice(`${result.created ?? 0} relance(s) préparée(s) à partir des factures en retard.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const send = async (reminder: Reminder) => {
    setBusy(reminder.id);
    setError('');
    setNotice('');
    try {
      const result = await api<{ message?: string }>(`/api/reminders/${reminder.id}/send`, { body: {} });
      setNotice(result.message ?? 'Relance envoyée.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const draftAi = async (invoiceId: string) => {
    setBusy(`ai-${invoiceId}`);
    setError('');
    try {
      const result = await api<{ message?: string; content?: string }>('/api/ai/reminder-message', {
        body: { invoiceId, tone: 'courtois' },
      });
      setNotice('Message proposé par PayFlow AI — à valider avant envoi.');
      setDraftFor(invoiceId);
      setDraft(result.message ?? result.content ?? '');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const remove = async (reminder: Reminder) => {
    if (!window.confirm('Supprimer cette relance préparée ?')) return;
    try {
      await api(`/api/reminders/${reminder.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (loading) return <Spinner label="Chargement des automatisations…" />;

  return (
    <div>
      <PageHeader
        title="Automatisations"
        description="Détection des retards, préparation des relances et envoi après validation."
        actions={
          <Button onClick={() => void generateAll()} loading={busy === 'generate'} icon={<Zap size={15} />}>
            Préparer les relances
          </Button>
        }
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {notice ? <div className="mb-4"><Alert tone="success" onClose={() => setNotice('')}>{notice}</Alert></div> : null}

      {!hasFeature('reminders') ? (
        <div className="mb-4">
          <Alert tone="warning" title="Relances réservées aux offres payantes">
            Passez à PRO pour préparer et envoyer des relances automatiques.{' '}
            <Link to="/app/abonnement" className="font-semibold underline">Voir les offres</Link>
          </Alert>
        </div>
      ) : null}

      {!emailReady ? (
        <div className="mb-4">
          <Alert tone="info" title="Envoi d’e-mails non configuré">
            Les relances peuvent être préparées et validées, mais l’envoi nécessite la configuration SMTP du serveur
            (SMTP_HOST, SMTP_USER, SMTP_PASS).
          </Alert>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card padded={false}>
          <div className="border-b border-line p-4">
            <CardTitle title="Factures à relancer" subtitle="Échéances dépassées non réglées" />
          </div>
          {candidates.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={<RefreshCw size={22} />} title="Aucun retard détecté" description="Toutes vos échéances sont à jour." />
            </div>
          ) : (
            <ul className="divide-y divide-line/60">
              {candidates.map((candidate) => (
                <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <Link to={`/app/factures/${candidate.id}`} className="text-sm font-semibold text-ink hover:underline">
                      {candidate.number}
                    </Link>
                    <p className="truncate text-xs text-ink-soft">
                      {candidate.clientName} · {money(candidate.remaining)} · {candidate.daysLate} j de retard
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busy === `ai-${candidate.id}`}
                      disabled={!hasFeature('ai')}
                      onClick={() => void draftAi(candidate.id)}
                      icon={<Sparkles size={13} />}
                    >
                      IA
                    </Button>
                    <Button
                      size="sm"
                      loading={busy === candidate.id}
                      disabled={!hasFeature('reminders')}
                      onClick={() => void prepare(candidate.id)}
                    >
                      Préparer
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padded={false}>
          <div className="border-b border-line p-4">
            <CardTitle title="Historique des relances" subtitle="Aucun envoi sans validation" />
          </div>
          {reminders.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={<Send size={22} />} title="Aucune relance" description="Préparez une relance depuis une facture en retard." />
            </div>
          ) : (
            <ul className="divide-y divide-line/60">
              {reminders.map((reminder) => (
                <li key={reminder.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {reminder.invoiceNumber} · niveau {reminder.level}
                      </p>
                      <p className="truncate text-xs text-ink-soft">
                        {reminder.clientName} · {money(reminder.amount)} · échéance {dateLabel(reminder.dueDate)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge status={reminder.status} />
                      {reminder.status === 'draft' || reminder.status === 'scheduled' ? (
                        <>
                          <button
                            onClick={() => {
                              setDraftFor(reminder.id);
                              setDraft(reminder.message);
                            }}
                            className="rounded-lg p-1.5 text-ink-soft hover:bg-mist"
                            title="Voir / modifier"
                          >
                            <Wand2 size={14} />
                          </button>
                          <button
                            onClick={() => void send(reminder)}
                            disabled={busy === reminder.id || !emailReady || !hasFeature('reminders')}
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 disabled:opacity-40"
                            title="Envoyer"
                          >
                            <Send size={14} />
                          </button>
                          <button
                            onClick={() => void remove(reminder)}
                            className="rounded-lg p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600"
                            title="Supprimer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {reminder.sentAt ? (
                    <p className="mt-1 text-[11px] text-ink-soft">Envoyée le {dateTimeLabel(reminder.sentAt)}</p>
                  ) : null}
                  {reminder.error ? <p className="mt-1 text-[11px] text-rose-600">{reminder.error}</p> : null}
                  {draftFor === reminder.id ? (
                    <div className="mt-2">
                      <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={5} />
                      <p className="mt-1 text-[11px] text-ink-soft">
                        Le message est enregistré tel qu’il a été préparé ; l’envoi reste une action manuelle.
                      </p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-emerald-soft p-2 text-night-900"><Lock size={16} /></span>
          <div>
            <p className="text-sm font-semibold text-ink">Règles appliquées</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs text-ink-soft">
              <li>Une facture intégralement réglée ne reçoit plus aucune relance.</li>
              <li>Les relances passent en « annulée » si la facture est annulée ou payée.</li>
              <li>Chaque envoi est journalisé dans l’activité de l’entreprise.</li>
            </ul>
          </div>
        </div>
      </Card>
    </div>
  );
}
