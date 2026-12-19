import { useState } from 'react';
import type { FormEvent } from 'react';
import { Dumbbell } from 'lucide-react';
import type { SessionUser } from './data';
import { extractApiError, loginApi } from './data';
import type { Lang } from './i18n';
import { COPY } from './i18n';

export function Login({ lang, onLangChange, onSignedIn }: {
  lang: Lang;
  onLangChange: (next: Lang) => void;
  onSignedIn: (user: SessionUser) => void;
}) {
  const t = COPY[lang].auth;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      onSignedIn(await loginApi(username, password));
    } catch (reason) {
      setError(extractApiError(reason, t.failed));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-lang">
          <button
            type="button"
            className="lang-button"
            onClick={() => onLangChange(lang === 'en' ? 'id' : 'en')}
            aria-label={COPY[lang].topbar.language}
          >
            {lang.toUpperCase()}
          </button>
        </div>
        <div className="brand">
          <div className="brand-mark"><Dumbbell size={19} /></div>
          <span>gymnasyum<span className="brand-dot">.</span></span>
        </div>
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <label className="form-field">
          <span>{t.username}</span>
          <input
            autoFocus
            required
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span>{t.password}</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button type="submit" className="primary-button" disabled={submitting}>
          {submitting ? t.signingIn : t.signIn}
        </button>
      </form>
    </main>
  );
}
