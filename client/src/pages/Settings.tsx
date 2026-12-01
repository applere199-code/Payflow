import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Building2, Laptop, LogOut, Plus, ShieldCheck, Smartphone, User } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Field, Input, Spinner, Tabs, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateLabel, dateTimeLabel } from '../lib/format';

interface DeviceSession {
  id: string;
  ip: string | null;
  lastSeenAt: string;
  createdAt: string;
  current: boolean;
}

interface Device {
  deviceId: string;
  name: string;
  type: string;
  browser: string;
  os: string;
  current: boolean;
  sessions: DeviceSession[];
}

interface SessionsResponse {
  devices: Device[];
  limits: { maxDevices: number; maxSessions: number };
  history: { id: string; deviceName: string; ip: string | null; createdAt: string; revokedAt: string; reason: string | null }[];
  historyAvailable: boolean;
}

interface ActivityEntry {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
}

const TABS = [
  { id: 'profil', label: 'Profil' },
  { id: 'entreprise', label: 'Entreprise' },
  { id: 'securite', label: 'Sécurité & appareils' },
  { id: 'activite', label: 'Activité' },
];

const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Connexion',
  'auth.logout': 'Déconnexion',
  'auth.signup': 'Création de compte',
  'auth.password_changed': 'Mot de passe modifié',
  'auth.session_revoked': 'Session déconnectée',
  'profile.updated': 'Profil mis à jour',
  'organization.updated': 'Entreprise mise à jour',
  'client.created': 'Client créé',
  'client.updated': 'Client modifié',
  'client.deleted': 'Client supprimé',
  'invoice.created': 'Facture créée',
  'invoice.updated': 'Facture modifiée',
  'invoice.sent': 'Facture envoyée',
  'invoice.status_changed': 'Statut de facture modifié',
  'invoice.deleted': 'Facture supprimée',
  'invoice.pdf': 'PDF généré',
  'payment.created': 'Paiement enregistré',
  'payment.confirmed': 'Paiement confirmé',
  'payment.canceled': 'Paiement annulé',
  'expense.created': 'Dépense créée',
  'expense.deleted': 'Dépense supprimée',
  'reminder.created': 'Relance préparée',
  'reminder.sent': 'Relance envoyée',
  'ai.analysis': 'Analyse IA',
  'ai.assistant': 'Question à l’assistant',
};

export default function Settings() {
  const { session, refresh } = useAuth();
  const [tab, setTab] = useState('profil');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const [fullName, setFullName] = useState(session?.user.fullName ?? '');
  const [locale, setLocale] = useState(session?.user.locale ?? 'fr');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });

  const [org, setOrg] = useState({
    name: session?.org.name ?? '',
    legalName: session?.org.legalName ?? '',
    siret: session?.org.siret ?? '',
    vatNumber: session?.org.vatNumber ?? '',
    addressLine1: session?.org.addressLine1 ?? '',
    postalCode: session?.org.postalCode ?? '',
    city: session?.org.city ?? '',
    email: session?.org.email ?? '',
    phone: session?.org.phone ?? '',
    invoicePrefix: session?.org.invoicePrefix ?? 'PF',
    defaultTaxRate: session?.org.defaultTaxRate ?? 20,
    defaultPaymentTerms: session?.org.defaultPaymentTerms ?? 30,
    iban: session?.org.iban ?? '',
    bic: session?.org.bic ?? '',
    legalMentions: session?.org.legalMentions ?? '',
    vatExempt: session?.org.vatExempt ?? false,
  });

  const [devices, setDevices] = useState<SessionsResponse | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [limitedToDays, setLimitedToDays] = useState<number | null>(null);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [newOrg, setNewOrg] = useState('');

  const loadSessions = useCallback(async () => {
    try {
      const result = await api<SessionsResponse>('/api/account/sessions');
      setDevices(result);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  const loadActivity = useCallback(async () => {
    try {
      const result = await api<{ activity: ActivityEntry[]; limitedToDays: number | null }>('/api/account/activity');
      setActivity(result.activity ?? []);
      setLimitedToDays(result.limitedToDays ?? null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    setFullName(session.user.fullName);
    setLocale(session.user.locale ?? 'fr');
    setOrg({
      name: session.org.name,
      legalName: session.org.legalName ?? '',
      siret: session.org.siret ?? '',
      vatNumber: session.org.vatNumber ?? '',
      addressLine1: session.org.addressLine1 ?? '',
      postalCode: session.org.postalCode ?? '',
      city: session.org.city ?? '',
      email: session.org.email ?? '',
      phone: session.org.phone ?? '',
      invoicePrefix: session.org.invoicePrefix,
      defaultTaxRate: session.org.defaultTaxRate,
      defaultPaymentTerms: session.org.defaultPaymentTerms,
      iban: session.org.iban ?? '',
      bic: session.org.bic ?? '',
      legalMentions: session.org.legalMentions ?? '',
      vatExempt: session.org.vatExempt,
    });
  }, [session]);

  useEffect(() => {
    if (tab !== 'securite' && tab !== 'activite') return;
    setLoadingExtra(true);
    void Promise.all([loadSessions(), loadActivity()]).finally(() => setLoadingExtra(false));
  }, [tab, loadSessions, loadActivity]);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('profile');
    setError('');
    setNotice('');
    try {
      await api('/api/account/me', { method: 'PATCH', body: { fullName, locale } });
      await refresh();
      setNotice('Profil mis à jour.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (passwords.newPassword !== passwords.confirm) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setBusy('password');
    setError('');
    setNotice('');
    try {
      const result = await api<{ message?: string }>('/api/account/me/password', {
        body: { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword },
      });
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      setNotice(result.message ?? 'Mot de passe mis à jour.');
      await loadSessions();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const saveOrg = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('org');
    setError('');
    setNotice('');
    try {
      await api('/api/account/organization', {
        method: 'PATCH',
        body: {
          ...org,
          defaultTaxRate: Number(org.defaultTaxRate),
          defaultPaymentTerms: Number(org.defaultPaymentTerms),
          legalName: org.legalName || null,
          siret: org.siret || null,
          vatNumber: org.vatNumber || null,
          addressLine1: org.addressLine1 || null,
          postalCode: org.postalCode || null,
          city: org.city || null,
          email: org.email || null,
          phone: org.phone || null,
          iban: org.iban || null,
          bic: org.bic || null,
          legalMentions: org.legalMentions || null,
        },
      });
      await refresh();
      setNotice('Informations de l’entreprise enregistrées.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const revoke = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await api(`/api/account/sessions/${id}`, { method: 'DELETE' });
      setNotice('Appareil déconnecté.');
      await loadSessions();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const revokeAll = async () => {
    if (!window.confirm('Déconnecter tous les autres appareils ?')) return;
    setBusy('all');
    setError('');
    try {
      await api('/api/account/sessions', { method: 'DELETE' });
      setNotice('Tous les autres appareils ont été déconnectés.');
      await loadSessions();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const createOrg = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('newOrg');
    setError('');
    try {
      await api('/api/account/organization', { body: { name: newOrg } });
      setNewOrg('');
      await refresh();
      setNotice('Nouvelle entreprise créée et sélectionnée.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const switchOrg = async (id: string) => {
    setBusy(id);
    try {
      await api('/api/account/organization/switch', { body: { orgId: id } });
      await refresh();
      setNotice('Entreprise changée.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  if (!session) return null;

  return (
    <div>
      <PageHeader title="Paramètres" description="Profil, entreprise, sécurité et journal d’activité." />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {notice ? <div className="mb-4"><Alert tone="success" onClose={() => setNotice('')}>{notice}</Alert></div> : null}

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      <div className="mt-4 space-y-4">
        {tab === 'profil' ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardTitle title="Informations personnelles" subtitle="Nom affiché et langue de l’interface" />
              <form className="mt-4 space-y-3" onSubmit={saveProfile}>
                <Field label="Nom complet">
                  <Input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} />
                </Field>
                <Field label="Adresse e-mail">
                  <Input value={session.user.email} disabled />
                </Field>
                <Field label="Langue">
                  <select
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-emerald-flow focus:ring-2 focus:ring-emerald-flow/20"
                    value={locale}
                    onChange={(event) => setLocale(event.target.value)}
                  >
                    <option value="fr">Français</option>
                    <option value="en">English</option>
                  </select>
                </Field>
                <div className="flex items-center gap-2 text-xs text-ink-soft">
                  <Badge tone={session.user.emailVerified ? 'success' : 'warning'}>
                    {session.user.emailVerified ? 'E-mail vérifié' : 'E-mail non vérifié'}
                  </Badge>
                  <span>Compte créé le {dateLabel(session.user.createdAt)}</span>
                </div>
                <Button type="submit" loading={busy === 'profile'} icon={<User size={15} />}>
                  Enregistrer
                </Button>
              </form>
            </Card>

            <Card>
              <CardTitle title="Mot de passe" subtitle="Le changement déconnecte les autres sessions" />
              <form className="mt-4 space-y-3" onSubmit={savePassword}>
                <Field label="Mot de passe actuel">
                  <Input
                    type="password"
                    value={passwords.currentPassword}
                    onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })}
                    required
                    autoComplete="current-password"
                  />
                </Field>
                <Field label="Nouveau mot de passe" hint="8 caractères minimum">
                  <Input
                    type="password"
                    value={passwords.newPassword}
                    onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Confirmer le nouveau mot de passe">
                  <Input
                    type="password"
                    value={passwords.confirm}
                    onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </Field>
                <Button type="submit" variant="outline" loading={busy === 'password'} icon={<ShieldCheck size={15} />}>
                  Mettre à jour
                </Button>
              </form>
            </Card>
          </div>
        ) : null}

        {tab === 'entreprise' ? (
          <div className="space-y-4">
            <Card>
              <CardTitle
                title="Identité de facturation"
                subtitle="Ces informations apparaissent sur vos factures (mentions légales françaises)"
              />
              <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={saveOrg}>
                <Field label="Nom commercial">
                  <Input value={org.name} onChange={(event) => setOrg({ ...org, name: event.target.value })} required />
                </Field>
                <Field label="Raison sociale">
                  <Input value={org.legalName} onChange={(event) => setOrg({ ...org, legalName: event.target.value })} />
                </Field>
                <Field label="SIRET">
                  <Input value={org.siret} onChange={(event) => setOrg({ ...org, siret: event.target.value })} />
                </Field>
                <Field label="N° TVA intracommunautaire">
                  <Input value={org.vatNumber} onChange={(event) => setOrg({ ...org, vatNumber: event.target.value })} />
                </Field>
                <Field label="Adresse">
                  <Input value={org.addressLine1} onChange={(event) => setOrg({ ...org, addressLine1: event.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Code postal">
                    <Input value={org.postalCode} onChange={(event) => setOrg({ ...org, postalCode: event.target.value })} />
                  </Field>
                  <Field label="Ville">
                    <Input value={org.city} onChange={(event) => setOrg({ ...org, city: event.target.value })} />
                  </Field>
                </div>
                <Field label="E-mail de facturation">
                  <Input type="email" value={org.email} onChange={(event) => setOrg({ ...org, email: event.target.value })} />
                </Field>
                <Field label="Téléphone">
                  <Input value={org.phone} onChange={(event) => setOrg({ ...org, phone: event.target.value })} />
                </Field>
                <Field label="Préfixe de facture">
                  <Input
                    value={org.invoicePrefix}
                    maxLength={10}
                    onChange={(event) => setOrg({ ...org, invoicePrefix: event.target.value })}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="TVA par défaut (%)">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      value={org.defaultTaxRate}
                      onChange={(event) => setOrg({ ...org, defaultTaxRate: Number(event.target.value) })}
                    />
                  </Field>
                  <Field label="Échéance (jours)">
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      value={org.defaultPaymentTerms}
                      onChange={(event) => setOrg({ ...org, defaultPaymentTerms: Number(event.target.value) })}
                    />
                  </Field>
                </div>
                <Field label="IBAN">
                  <Input value={org.iban} onChange={(event) => setOrg({ ...org, iban: event.target.value })} />
                </Field>
                <Field label="BIC">
                  <Input value={org.bic} onChange={(event) => setOrg({ ...org, bic: event.target.value })} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Mentions légales complémentaires" hint="Ex. : TVA non applicable, art. 293 B du CGI">
                    <Textarea
                      rows={3}
                      value={org.legalMentions}
                      onChange={(event) => setOrg({ ...org, legalMentions: event.target.value })}
                    />
                  </Field>
                </div>
                <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={org.vatExempt}
                    onChange={(event) => setOrg({ ...org, vatExempt: event.target.checked })}
                    className="h-4 w-4 rounded border-line"
                  />
                  Franchise de TVA (aucune TVA appliquée par défaut)
                </label>
                <div className="sm:col-span-2">
                  <Button type="submit" loading={busy === 'org'} icon={<Building2 size={15} />}>
                    Enregistrer l’entreprise
                  </Button>
                </div>
              </form>
            </Card>

            <Card>
              <CardTitle title="Mes entreprises" subtitle={`${session.organizations.length} entreprise(s) accessible(s)`} />
              <ul className="mt-3 divide-y divide-line/60">
                {session.organizations.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-ink">{item.name}</p>
                      <p className="text-[11px] text-ink-soft">Rôle : {item.role}</p>
                    </div>
                    {item.id === session.org.id ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Button size="sm" variant="outline" loading={busy === item.id} onClick={() => void switchOrg(item.id)}>
                        Ouvrir
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <form className="mt-3 flex items-end gap-2" onSubmit={createOrg}>
                <div className="flex-1">
                  <Field label="Créer une entreprise">
                    <Input
                      value={newOrg}
                      onChange={(event) => setNewOrg(event.target.value)}
                      placeholder="Nom de la nouvelle entreprise"
                      required
                      minLength={2}
                    />
                  </Field>
                </div>
                <Button type="submit" variant="outline" loading={busy === 'newOrg'} icon={<Plus size={15} />}>
                  Créer
                </Button>
              </form>
            </Card>
          </div>
        ) : null}

        {tab === 'securite' ? (
          <div className="space-y-4">
            {loadingExtra && !devices ? <Spinner label="Chargement des appareils…" /> : null}
            {devices ? (
              <>
                <Card padded={false}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
                    <CardTitle
                      title="Appareils connectés"
                      subtitle={`${devices.devices.length} / ${devices.limits.maxDevices} appareils · ${devices.limits.maxSessions} session(s) simultanée(s)`}
                    />
                    <Button size="sm" variant="ghost" onClick={() => void revokeAll()} loading={busy === 'all'} icon={<LogOut size={14} />}>
                      Déconnecter les autres
                    </Button>
                  </div>
                  {devices.devices.length === 0 ? (
                    <div className="p-4">
                      <EmptyState icon={<Laptop size={22} />} title="Aucun appareil" description="Aucune session active." />
                    </div>
                  ) : (
                    <ul className="divide-y divide-line/60">
                      {devices.devices.map((device) => {
                        const Icon = device.type === 'mobile' ? Smartphone : Laptop;
                        const latest = device.sessions[0];
                        return (
                          <li key={device.deviceId} className="flex flex-wrap items-center justify-between gap-3 p-4">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mist text-ink">
                                <Icon size={16} />
                              </span>
                              <div className="min-w-0">
                                <p className="flex items-center gap-2 text-sm font-medium text-ink">
                                  {device.name}
                                  {device.current ? <Badge tone="success">Session actuelle</Badge> : null}
                                </p>
                                <p className="text-[11px] text-ink-soft">
                                  {device.browser} · {device.os} · dernière activité{' '}
                                  {latest ? dateTimeLabel(latest.lastSeenAt) : '—'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {device.sessions.map((item) => (
                                <Button
                                  key={item.id}
                                  size="sm"
                                  variant={item.current ? 'ghost' : 'outline'}
                                  loading={busy === item.id}
                                  onClick={() => void revoke(item.id)}
                                >
                                  {item.current ? 'Cette session' : 'Déconnecter'}
                                </Button>
                              ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>

                {devices.historyAvailable ? (
                  <Card padded={false}>
                    <div className="border-b border-line p-4">
                      <CardTitle title="Historique des connexions" subtitle="Sessions révoquées récemment" />
                    </div>
                    <ul className="divide-y divide-line/60">
                      {devices.history.length === 0 ? (
                        <li className="px-4 py-6 text-center text-sm text-ink-soft">Aucune session révoquée.</li>
                      ) : (
                        devices.history.map((entry) => (
                          <li key={entry.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                            <span className="text-ink">{entry.deviceName ?? 'Appareil inconnu'}</span>
                            <span className="text-ink-soft">
                              {dateTimeLabel(entry.revokedAt)} · {entry.reason ?? 'déconnexion'}
                            </span>
                          </li>
                        ))
                      )}
                    </ul>
                  </Card>
                ) : (
                  <Alert tone="info" title="Historique des connexions">
                    L’historique complet des connexions est inclus dans BUSINESS MAX.
                  </Alert>
                )}
              </>
            ) : null}
          </div>
        ) : null}

        {tab === 'activite' ? (
          <Card padded={false}>
            <div className="border-b border-line p-4">
              <CardTitle
                title="Journal d’activité"
                subtitle={
                  limitedToDays ? `Limité aux ${limitedToDays} derniers jours avec l’offre actuelle` : 'Historique complet'
                }
              />
            </div>
            {loadingExtra && activity.length === 0 ? <div className="p-4"><Spinner /></div> : null}
            {activity.length === 0 && !loadingExtra ? (
              <div className="p-4">
                <EmptyState icon={<ShieldCheck size={22} />} title="Aucune activité" description="Vos actions apparaîtront ici." />
              </div>
            ) : (
              <ul className="divide-y divide-line/60">
                {activity.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <span className="text-ink">{ACTION_LABELS[entry.action] ?? entry.action}</span>
                    <span className="text-[11px] text-ink-soft">{dateTimeLabel(entry.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
