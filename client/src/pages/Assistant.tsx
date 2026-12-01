import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Lock, Send, Sparkles, TrendingUp, TriangleAlert, Wallet } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateTimeLabel } from '../lib/format';

type Kind = 'revenue' | 'expenses' | 'forecast' | 'anomalies' | 'summary' | 'suggestions';

const ANALYSES: { kind: Kind; title: string; description: string; icon: typeof TrendingUp }[] = [
  { kind: 'revenue', title: 'Analyse des revenus', description: 'Évolution du CA, concentration clients et taux d’encaissement.', icon: TrendingUp },
  { kind: 'expenses', title: 'Analyse des dépenses', description: 'Répartition par catégorie et postes les plus lourds.', icon: Wallet },
  { kind: 'forecast', title: 'Prévision de trésorerie', description: 'Projection à partir des encaissements réels et des échéances.', icon: Sparkles },
  { kind: 'anomalies', title: 'Détection d’anomalies', description: 'Factures inhabituelles, retards et écarts de marge.', icon: TriangleAlert },
  { kind: 'summary', title: 'Résumé financier', description: 'Synthèse claire de la situation de l’entreprise.', icon: Bot },
  { kind: 'suggestions', title: 'Suggestions de rentabilité', description: 'Pistes concrètes pour améliorer la marge et le cash.', icon: Sparkles },
];

interface Insight {
  id: string;
  kind: string;
  promptSummary: string;
  content: string;
  model: string;
  createdAt: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
}

export default function Assistant() {
  const { hasFeature, planName } = useAuth();
  const [insights, setInsights] = useState<Insight[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [current, setCurrent] = useState<{ kind: string; content: string } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<{ configured: boolean; insights: Insight[] }>('/api/ai/insights');
      setInsights(result.insights ?? []);
      setConfigured(Boolean(result.configured));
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const analyze = async (kind: Kind) => {
    setBusy(kind);
    setError('');
    try {
      const result = await api<{ kind: string; content: string }>('/api/ai/analyze', { body: { kind } });
      setCurrent({ kind: result.kind, content: result.content });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const ask = async () => {
    const text = question.trim();
    if (text.length < 3) return;
    setError('');
    setBusy('assistant');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setQuestion('');
    try {
      const result = await api<{ content: string; createdAt: string }>('/api/ai/assistant', {
        body: { question: text },
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: result.content, createdAt: result.createdAt }]);
      await load();
    } catch (err) {
      setError(errorMessage(err));
      setMessages((prev) => [...prev, { role: 'assistant', content: `Erreur : ${errorMessage(err)}` }]);
    } finally {
      setBusy('');
    }
  };

  if (loading) return <Spinner label="Chargement de PayFlow AI…" />;

  if (!hasFeature('ai')) {
    return (
      <div>
        <PageHeader title="PayFlow AI" description="Assistant financier intelligent réservé à BUSINESS MAX." />
        <Card>
          <div className="mx-auto max-w-lg py-6 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-soft text-night-900">
              <Lock size={22} />
            </span>
            <h3 className="text-lg font-semibold text-ink">Disponible avec BUSINESS MAX</h3>
            <p className="mt-1 text-sm text-ink-soft">
              Analyses par IA, détection d’anomalies, prévisions avancées et génération de relances sont incluses dans
              l’offre BUSINESS MAX à 30,99 € par mois. Votre offre actuelle : {planName}.
            </p>
            <Link to="/app/abonnement" className="mt-4 inline-block">
              <Button>Découvrir BUSINESS MAX</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="PayFlow AI"
        description="Analyses calculées uniquement à partir des données réelles de votre entreprise."
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {!configured ? (
        <div className="mb-4">
          <Alert tone="warning" title="Clé IA non configurée">
            Renseignez AI_API_KEY côté serveur pour activer les analyses. Aucune réponse n’est simulée : sans clé, PayFlow
            AI reste inactif plutôt que d’inventer des chiffres.
          </Alert>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {ANALYSES.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.kind} className="flex flex-col justify-between">
              <div>
                <span className="mb-3 inline-flex rounded-xl bg-emerald-soft p-2 text-night-900">
                  <Icon size={16} />
                </span>
                <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-xs text-ink-soft">{item.description}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 w-full"
                loading={busy === item.kind}
                disabled={!configured}
                onClick={() => void analyze(item.kind)}
              >
                Lancer l’analyse
              </Button>
            </Card>
          );
        })}
      </div>

      {current ? (
        <Card className="mt-4">
          <CardTitle
            title={ANALYSES.find((item) => item.kind === current.kind)?.title ?? 'Analyse'}
            subtitle="Générée à partir de vos factures, paiements et dépenses enregistrés"
          />
          <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink">{current.content}</div>
        </Card>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" padded={false}>
          <div className="border-b border-line p-4">
            <CardTitle title="Assistant financier" subtitle="Posez une question sur votre trésorerie" />
          </div>
          <div className="max-h-80 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <EmptyState
                icon={<Bot size={22} />}
                title="Posez votre première question"
                description="Exemple : « Puis-je embaucher un alternant le mois prochain ? »"
              />
            ) : (
              messages.map((message, index) => (
                <div
                  key={`${message.role}-${index}`}
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm ${
                    message.role === 'user'
                      ? 'ml-auto bg-night-900 text-white'
                      : 'bg-mist text-ink'
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
                  {message.createdAt ? (
                    <p className="mt-1 text-[10px] opacity-60">{dateTimeLabel(message.createdAt)}</p>
                  ) : null}
                </div>
              ))
            )}
            {busy === 'assistant' ? <Spinner label="Analyse en cours…" /> : null}
            <div ref={bottomRef} />
          </div>
          <div className="border-t border-line p-3">
            <div className="flex items-end gap-2">
              <Textarea
                rows={2}
                value={question}
                placeholder="Votre question financière…"
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void ask();
                  }
                }}
              />
              <Button onClick={() => void ask()} loading={busy === 'assistant'} disabled={!configured} icon={<Send size={15} />}>
                Envoyer
              </Button>
            </div>
          </div>
        </Card>

        <Card className="xl:col-span-2" padded={false}>
          <div className="border-b border-line p-4">
            <CardTitle title="Historique des analyses" subtitle="30 dernières générations" />
          </div>
          {insights.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={<Sparkles size={22} />} title="Aucune analyse" description="Lancez une analyse pour commencer." />
            </div>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-line/60 overflow-y-auto">
              {insights.map((insight) => (
                <li key={insight.id} className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="neutral">{insight.kind}</Badge>
                    <span className="text-[11px] text-ink-soft">{dateTimeLabel(insight.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-3 text-xs text-ink-soft">{insight.content}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
