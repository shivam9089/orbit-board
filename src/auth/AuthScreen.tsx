import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, CircleHelp, LockKeyhole, Mail, Orbit } from 'lucide-react'
import { supabase } from '../lib/supabase'

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')

  function readableAuthError(reason: unknown) {
    const message = reason instanceof Error ? reason.message : ''
    if (/email address not authorized/i.test(message)) return 'Supabase’s built-in email sender only delivers to project team addresses. Configure custom SMTP in Supabase Authentication settings to send to other addresses.'
    if (/rate limit|too many requests/i.test(message)) return 'Supabase is rate limiting confirmation emails. Wait a minute before trying again; the built-in sender also has a low project-wide hourly limit.'
    if (/redirect.*(allow|url)|not allowed/i.test(message)) return `Add ${window.location.origin}/** to Supabase Authentication → URL Configuration → Redirect URLs, then resend the confirmation.`
    return message || 'We could not complete that request. Please try again.'
  }

  async function resendConfirmation() {
    if (!supabase || !confirmationEmail) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: confirmationEmail,
        options: { emailRedirectTo: `${window.location.origin}${window.location.search}` },
      })
      if (resendError) throw resendError
      setNotice(`Supabase accepted a resend request for ${confirmationEmail}. Delivery depends on the project's email provider and limits. If you already have an account, sign in or use Forgot password instead.`)
    } catch (reason) { setError(readableAuthError(reason)) }
    finally { setBusy(false) }
  }

  async function sendPasswordReset() {
    if (!supabase) return
    if (!email.trim()) { setError('Enter your email address first.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin })
      if (resetError) throw resetError
      setNotice('If an account exists for that email, a password reset link is on its way.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not request a reset link.')
    } finally { setBusy(false) }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: `${window.location.origin}${window.location.search}` },
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setConfirmationEmail(email.trim())
          setNotice('If this is a new, unconfirmed account, check your inbox and spam folder for a confirmation link. If you already have an account, sign in or use Forgot password instead.')
        } else setConfirmationEmail('')
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (signInError) throw signInError
      }
    } catch (reason) {
      setError(readableAuthError(reason))
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-screen">
    <div className="auth-decoration"><span className="auth-orbit auth-orbit-a" /><span className="auth-orbit auth-orbit-b" /><span className="auth-star">✳</span><div className="auth-note"><span className="auth-note-icon"><Check size={15} /></span><div><strong>Make progress visible.</strong><span>Bring the team into focus.</span></div></div></div>
    <section className="auth-main"><div className="auth-brand"><span className="auth-brand-mark"><Orbit size={19} /></span><span>orbit</span></div><div className="auth-card"><div className="auth-welcome"><span className="eyebrow">YOUR TEAM, IN MOTION</span><h1>{mode === 'signin' ? 'Welcome back.' : 'Start your workspace.'}</h1><p>{mode === 'signin' ? 'Pick up where your team left off.' : 'A little space to turn plans into progress.'}</p></div>
      <div className="auth-tabs" role="tablist" aria-label="Account access"><button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setError(''); setNotice(''); setConfirmationEmail('') }}>Sign in</button><button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setError(''); setNotice(''); setConfirmationEmail('') }}>Create account</button></div>
      <form className="auth-form" onSubmit={submit}>
        {mode === 'signup' && <label>Your name<div className="auth-input"><input autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Shivam Rathore" /></div></label>}
        <label>Email address<div className="auth-input"><Mail size={16} /><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></div></label>
        <label>Password<div className="auth-input"><LockKeyhole size={16} /><input type="password" minLength={8} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></div></label>
        {mode === 'signin' && <button type="button" className="auth-forgot" disabled={busy} onClick={() => void sendPasswordReset()}>Forgot password?</button>}
        {error && <p className="auth-message auth-error" role="alert">{error}</p>}{notice && <p className="auth-message auth-success" role="status">{notice}</p>}
        {mode === 'signup' && confirmationEmail && <button type="button" className="auth-resend" disabled={busy} onClick={() => void resendConfirmation()}>{busy ? 'Requesting…' : 'Resend confirmation email'}</button>}
        <button className="auth-submit" disabled={busy}>{busy ? 'One moment…' : mode === 'signin' ? 'Sign in to Orbit' : 'Create your account'} <ArrowRight size={16} /></button>
      </form>
      {mode === 'signup' && <p className="auth-smtp-note">Email is sent by Supabase. The built-in sender is limited to project team addresses and 2 emails per hour; configure custom SMTP for reliable delivery. Add this app’s origin to Auth redirect URLs so the link returns here.</p>}
      <p className="auth-terms"><CircleHelp size={13} /> Your workspace data is private to your team.</p>
    </div><footer className="auth-footer"><span>© 2026 Orbit workspace</span><span>Private by default</span></footer></section>
  </main>
}

export function PasswordRecoveryScreen() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    if (password !== confirmPassword) { setError('The passwords do not match.'); return }
    if (!supabase) return
    setBusy(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      setComplete(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the password.')
    } finally { setBusy(false) }
  }
  return <main className="auth-screen"><section className="backend-setup"><span className="auth-brand-mark"><LockKeyhole size={18} /></span><p className="eyebrow">ACCOUNT SECURITY</p><h1>Choose a new password.</h1><p>Use at least 8 characters for your Orbit account.</p>{complete ? <p className="auth-message auth-success" role="status">Password updated. Your workspace is ready.</p> : <form className="auth-form recovery-form" onSubmit={submit}><label>New password<div className="auth-input"><LockKeyhole size={16} /><input type="password" minLength={8} required autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div></label><label>Confirm password<div className="auth-input"><LockKeyhole size={16} /><input type="password" minLength={8} required autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div></label>{error && <p className="auth-message auth-error" role="alert">{error}</p>}<button className="auth-submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'} <ArrowRight size={16} /></button></form>}</section></main>
}
