import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Mail, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert, Button, Field, Input } from '../components/ui';

function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
        <Link to="/" className="mb-8 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-night-900 text-emerald-flow">
            <svg viewBox="0 0 32 32" className="h-5 w-5" fill="currentColor" aria-hidden>
              <path d="M8 24V8h9a5 5 0 0 1 0 10h-4v6z" />
            </svg>
          </span>
          <span className="text-sm font-semibold tracking-tight text-ink">PayFlow</span>
        </Link>
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p> : null}
          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-6 text-sm text-ink-soft">{footer}</div> : null}
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-night-900 p-12 text-white lg:flex lg:flex-col lg:justify-center">
        <div className="pointer-events-none absolute -top-24 -right-16 h-80 w-80 rounded-full bg-emerald-flow/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-20 h-80 w-80 rounded-full bg-emerald-flow/10 blur-3xl" />
        <div className="relative max-w-md">
          <p className="text-[11px] font-semibold tracking-widest text-emerald-flow uppercase">PayFlow</p>
          <h2 className="mt-3 text-3xl leading-tight font-semibold tracking-tight">
            Your business.<br />Your money.<br />Your flow.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/65">
            Facturation, encaissements, dépenses et trésorerie réunis dans une seule plateforme pensée pour les
            indépendants et les petites structures.
          </p>
          <ul className="mt-8 space-y-3 text-[13px] text-white/75">
            {[
              'Factures conformes et PDF professionnel',
              'Relances automatiques jusqu’au paiement',
              'Analyses IA sur vos données réelles',
              'Cloisonnement strict de chaque entreprise',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-flow" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Connexion"
      subtitle="Accédez à votre espace financier."
      footer={
        <>
          Pas encore de compte ?{' '}
          <Link to="/inscription" className="font-semibold text-night-900 hover:underline">
            Créer un compte
          </Link>
        </>
      }
    >
      {search.get('reset') === '1' ? (
        <div className="mb-4">
          <Alert tone="success" title="Mot de passe mis à jour">Vous pouvez vous connecter avec votre nouveau mot de passe.</Alert>
        </div>
      ) : null}
      {search.get('verified') === '1' ? (
        <div className="mb-4">
          <Alert tone="success" title="E-mail vérifié">Votre adresse e-mail est confirmée.</Alert>
        </div>
      ) : null}
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Adresse e-mail">
          <Input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="vous@entreprise.fr"
          />
        </Field>
        <Field label="Mot de passe">
          <Input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
          />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" loading={loading} className="w-full">
          Se connecter
        </Button>
        <div className="flex items-center justify-between text-xs">
          <Link to="/mot-de-passe-oublie" className="font-medium text-ink-soft hover:text-ink">
            Mot de passe oublié ?
          </Link>
          <Link to="/inscription" className="font-medium text-ink-soft hover:text-ink">
            Créer un compte
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const plan = search.get('plan');
  const [form, setForm] = useState({ fullName: '', orgName: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const chosenPlan =
    plan === 'pro'
      ? { name: 'PRO', price: '20,99 €/mois' }
      : plan === 'business'
        ? { name: 'BUSINESS MAX', price: '30,99 €/mois' }
        : null;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await signup({
        fullName: form.fullName.trim(),
        orgName: form.orgName.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      const target = plan === 'pro' || plan === 'business' ? `/app/abonnement?plan=${plan}` : '/app';
      if (result.verificationLink) {
        navigate('/verifier-email?pending=1', {
          replace: true,
          state: { link: result.verificationLink, next: target },
        });
      } else {
        navigate(target, { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Créer votre compte"
      subtitle={
        chosenPlan
          ? `Offre ${chosenPlan.name} sélectionnée (${chosenPlan.price}) : vous l’activerez juste après la création de votre compte.`
          : 'Gratuit, sans carte bancaire.'
      }
      footer={
        <>
          Déjà inscrit ?{' '}
          <Link to="/connexion" className="font-semibold text-night-900 hover:underline">
            Se connecter
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {chosenPlan ? (
          <p className="rounded-xl border border-emerald-flow/30 bg-emerald-flow/10 px-3 py-2 text-[12px] font-medium text-night-900">
            Offre choisie : {chosenPlan.name} — {chosenPlan.price}. Sans engagement, résiliable à tout moment.
          </p>
        ) : null}
        <Field label="Nom complet">
          <Input
            required
            value={form.fullName}
            onChange={(event) => setForm({ ...form, fullName: event.target.value })}
            placeholder="Camille Martin"
          />
        </Field>
        <Field label="Nom de l’entreprise">
          <Input
            required
            value={form.orgName}
            onChange={(event) => setForm({ ...form, orgName: event.target.value })}
            placeholder="Studio Martin"
          />
        </Field>
        <Field label="Adresse e-mail">
          <Input
            type="email"
            required
            autoComplete="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            placeholder="vous@entreprise.fr"
          />
        </Field>
        <Field label="Mot de passe" hint="10 caractères minimum, avec au moins une lettre et un chiffre.">
          <Input
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            placeholder="••••••••••"
          />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" loading={loading} className="w-full">
          Créer mon espace <ArrowRight size={15} />
        </Button>
        <p className="text-[11px] leading-relaxed text-ink-soft">
          En créant un compte, vous acceptez les conditions d’utilisation et la politique de confidentialité de
          PayFlow.
        </p>
      </form>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<{ message: string; link?: string } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await api<{ message: string; resetLink?: string }>('/api/auth/forgot-password', {
        body: { email: email.trim() },
      });
      setSent({ message: result.message, link: result.resetLink });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Mot de passe oublié"
      subtitle="Nous vous envoyons un lien sécurisé pour définir un nouveau mot de passe."
      footer={
        <Link to="/connexion" className="font-semibold text-night-900 hover:underline">
          Retour à la connexion
        </Link>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success" title="Demande enregistrée">
            {sent.message}
          </Alert>
          {sent.link ? (
            <div className="rounded-xl bg-mist p-3.5 text-xs text-ink-soft ring-1 ring-line">
              <p className="mb-1 font-semibold text-ink">Lien de réinitialisation</p>
              <Link to={sent.link.replace(/^https?:\/\/[^/]+/, '')} className="break-all text-night-900 underline">
                {sent.link}
              </Link>
              <p className="mt-2">
                Ce lien est affiché car l’envoi d’e-mails n’est pas configuré sur cet environnement.
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Adresse e-mail">
            <Input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vous@entreprise.fr"
            />
          </Field>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button type="submit" loading={loading} className="w-full" icon={<Mail size={15} />}>
            Envoyer le lien
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPassword() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(search.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setLoading(true);
    try {
      await api('/api/auth/reset-password', { body: { token, password } });
      navigate('/connexion?reset=1', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Nouveau mot de passe" subtitle="Choisissez un mot de passe robuste et unique.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Jeton de réinitialisation" hint="Pré-rempli depuis le lien reçu par e-mail.">
          <Input required value={token} onChange={(event) => setToken(event.target.value)} />
        </Field>
        <Field label="Nouveau mot de passe" hint="10 caractères minimum.">
          <Input
            type="password"
            required
            minLength={10}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Confirmer le mot de passe">
          <Input
            type="password"
            required
            minLength={10}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" loading={loading} className="w-full">
          Enregistrer le mot de passe
        </Button>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmail() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const next = (location.state as { next?: string } | null)?.next ?? '/app';
  const { session, refresh } = useAuth();
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>(search.get('token') ? 'loading' : 'idle');
  const [message, setMessage] = useState('');
  const token = search.get('token');

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const result = await api<{ message: string }>('/api/auth/verify-email', { body: { token } });
        if (!active) return;
        setMessage(result.message);
        setState('ok');
        await refresh();
      } catch (err) {
        if (!active) return;
        setMessage(errorMessage(err));
        setState('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [token, refresh]);

  const resend = async () => {
    setState('loading');
    try {
      const result = await api<{ message: string }>('/api/auth/resend-verification', { method: 'POST' });
      setMessage(result.message);
      setState('ok');
    } catch (err) {
      setMessage(errorMessage(err));
      setState('error');
    }
  };

  return (
    <AuthLayout
      title="Vérification de l’e-mail"
      subtitle="La vérification sécurise votre compte et débloque l’envoi de factures par e-mail."
      footer={
        <Link to={session ? '/app' : '/connexion'} className="font-semibold text-night-900 hover:underline">
          {session ? 'Retour à mon espace' : 'Retour à la connexion'}
        </Link>
      }
    >
      <div className="space-y-4">
        {state === 'loading' ? (
          <Alert tone="info">Vérification en cours…</Alert>
        ) : state === 'ok' ? (
          <Alert tone="success" title="E-mail vérifié">
            {message}
          </Alert>
        ) : state === 'error' ? (
          <Alert tone="error" title="Vérification impossible">
            {message}
          </Alert>
        ) : (
          <div className="rounded-xl bg-mist p-4 ring-1 ring-line">
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={18} className="mt-0.5 text-night-900" />
              <div className="text-[13px] text-ink-soft">
                <p className="font-semibold text-ink">Un e-mail de confirmation vous a été envoyé.</p>
                <p className="mt-1">
                  Ouvrez le lien reçu pour activer toutes les fonctionnalités. Si vous ne le trouvez pas,
                  demandez un nouvel envoi.
                </p>
              </div>
            </div>
          </div>
        )}

        {session && !session.user.emailVerified ? (
          <Button variant="outline" onClick={resend} className="w-full" icon={<AlertCircle size={15} />}>
            Renvoyer l’e-mail de vérification
          </Button>
        ) : null}

        {session ? (
          <Button onClick={() => navigate(next)} className="w-full">
            Continuer vers mon espace
          </Button>
        ) : null}
      </div>
    </AuthLayout>
  );
}
