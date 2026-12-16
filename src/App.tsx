import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import {
  AlertCircle,
  ArrowDownLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  FlaskConical,
  HandCoins,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  Package,
  Plus,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { auth as configuredAuth, db as configuredDb, isFirebaseConfigured } from "./lib/firebase";
import {
  createInstallments,
  createLoanSchedule,
  dateOnly,
  dateTime,
  getPaidTotal,
  getInstallmentBalance,
  getInstallmentLateInterest,
  getInterestLevel,
  getPaymentTiming,
  getProjectedProfit,
  getRecordStatus,
  getRemaining,
  money,
  roundMoney,
  toDateTimeLocal,
  type LoanFrequency,
  type LoanInterestMethod,
  type NewPortfolioRecord,
  type PortfolioRecord,
  type RecordKind,
} from "./lib/model";
import { createRecord, registerPayment, watchRecords } from "./lib/records";

type Screen = "overview" | "perfumes" | "loans";
type PeriodFilter = "all" | "7days" | "30days" | "custom";

function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className={`brand-mark${small ? " brand-mark-small" : ""}`}>
      <FlaskConical size={small ? 19 : 21} strokeWidth={1.8} />
    </div>
  );
}

function FirebaseSetup() {
  return (
    <main className="setup-page">
      <section className="setup-card">
        <Logo />
        <span className="eyebrow">CASI LISTO PARA EMPEZAR</span>
        <h1>Conecta tu proyecto de Firebase</h1>
        <p>
          La aplicación guarda la cartera en tu propio proyecto. Agrega la configuración de
          Firebase para habilitar el inicio de sesión y sincronizar tus datos.
        </p>
        <ol className="setup-steps">
          <li>
            <span>1</span>
            <div>En Firebase Console, abre <strong>Configuración del proyecto → Tus apps</strong> y
              registra una aplicación web.</div>
          </li>
          <li>
            <span>2</span>
            <div>Copia sus valores al archivo <code>.env.local</code>, usando como guía{" "}
              <code>.env.example</code>.</div>
          </li>
          <li>
            <span>3</span>
            <div>Activa <strong>Authentication → Correo electrónico/contraseña</strong> y crea la base
              de datos en <strong>Firestore Database</strong>.</div>
          </li>
          <li>
            <span>4</span>
            <div>Sigue la guía de <code>README.md</code> para publicar las reglas y alojar el sitio.</div>
          </li>
        </ol>
        <div className="setup-note">
          <ShieldCheck size={18} />
          <span>
            Nunca pongas una clave de cuenta de servicio en la página. La configuración web de
            Firebase se protege con las reglas de Firestore incluidas.
          </span>
        </div>
      </section>
    </main>
  );
}

function AuthScreen({ auth }: { auth: Auth }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const friendlyError = (reason: unknown) => {
    const code =
      typeof reason === "object" && reason !== null && "code" in reason
        ? String(reason.code)
        : "";
    const messages: Record<string, string> = {
      "auth/invalid-email": "Escribe un correo electrónico válido.",
      "auth/invalid-credential": "El correo o la contraseña no son correctos.",
      "auth/email-already-in-use": "Ya existe una cuenta con ese correo.",
      "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
      "auth/too-many-requests": "Hubo demasiados intentos. Espera un momento y vuelve a intentar.",
      "auth/network-request-failed": "No se pudo conectar. Revisa tu conexión a internet.",
      "auth/operation-not-allowed":
        "Activa el método Correo electrónico/contraseña en Firebase Authentication.",
    };
    return messages[code] ?? "No se pudo completar el acceso. Intenta de nuevo.";
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (mode === "register") {
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) await updateProfile(credential.user, { displayName: name.trim() });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setError("");
    setNotice("");
    if (!email.trim()) {
      setError("Escribe tu correo para enviarte el enlace de recuperación.");
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice("Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.");
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-intro">
        <div className="auth-brand"><Logo /><span>Aroma <i>&amp;</i> Cartera</span></div>
        <div className="auth-message">
          <span className="eyebrow">TU NEGOCIO, EN ORDEN</span>
          <h1>Vende con confianza.<br /><em>Cobra con claridad.</em></h1>
          <p>Perfumes, préstamos y pagos en un solo lugar. Lleva tus números al día y ten siempre a la vista quién te debe.</p>
          <div className="auth-points">
            <span><Check size={16} /> Cuotas y fechas de vencimiento</span>
            <span><Check size={16} /> Ganancia por artículo y préstamo</span>
            <span><Check size={16} /> Tu información privada en Firebase</span>
          </div>
        </div>
        <span className="auth-footer">Control sencillo para crecer con tranquilidad.</span>
      </section>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <span className="eyebrow">{mode === "login" ? "QUÉ BUENO VERTE" : "COMIENZA AQUÍ"}</span>
          <h2>{mode === "login" ? "Inicia sesión" : "Crea tu cuenta"}</h2>
          <p className="auth-subtitle">
            {mode === "login" ? "Ingresa para revisar tu cartera." : "Tu espacio privado para organizar tus ventas y cobros."}
          </p>
          <form onSubmit={submit} className="auth-form">
            {mode === "register" && (
              <label className="field">
                <span>Tu nombre</span>
                <div className="input-icon"><UserRound size={17} /><input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Nombre" /></div>
              </label>
            )}
            <label className="field">
              <span>Correo electrónico</span>
              <div className="input-icon"><Mail size={17} /><input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required placeholder="tu@correo.com" /></div>
            </label>
            <label className="field">
              <span>Contraseña</span>
              <div className="input-icon"><LockKeyhole size={17} /><input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required placeholder="Al menos 6 caracteres" /></div>
            </label>
            {error && <div className="inline-message error-message"><AlertCircle size={16} />{error}</div>}
            {notice && <div className="inline-message success-message"><CheckCircle2 size={16} />{notice}</div>}
            <button className="button button-dark auth-submit" type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : null}
              {busy ? "Un momento..." : mode === "login" ? "Entrar a mi cartera" : "Crear cuenta"}
              {!busy && <ChevronRight size={17} />}
            </button>
          </form>
          {mode === "login" && <button className="text-button forgot-link" onClick={resetPassword} disabled={busy}>¿Olvidaste tu contraseña?</button>}
          <div className="auth-switch">
            {mode === "login" ? "¿Primera vez por aquí?" : "¿Ya tienes una cuenta?"}
            <button className="text-button" onClick={() => { setError(""); setNotice(""); setMode(mode === "login" ? "register" : "login"); }}>
              {mode === "login" ? "Crear cuenta" : "Iniciar sesión"}
            </button>
          </div>
          <div className="auth-secure"><ShieldCheck size={15} /> Acceso seguro y datos protegidos por Firebase</div>
        </div>
      </section>
    </main>
  );
}

function App() {
  if (!isFirebaseConfigured || !configuredAuth || !configuredDb) {
    return <FirebaseSetup />;
  }
  return <SessionApp auth={configuredAuth} db={configuredDb} />;
}

function SessionApp({ auth, db }: { auth: Auth; db: Firestore }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    return onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setLoading(false);
      },
      () => {
        setAuthError("No se pudo verificar la sesión. Recarga la página e intenta nuevamente.");
        setLoading(false);
      },
    );
  }, [auth]);

  if (loading) return <div className="loading-screen"><LoaderCircle className="spin" size={24} /><span>Preparando tu cartera...</span></div>;
  if (!user) return <><AuthScreen auth={auth} />{authError && <div className="floating-error">{authError}</div>}</>;
  return <Dashboard auth={auth} db={db} user={user} />;
}

function Dashboard({ auth, db, user }: { auth: Auth; db: Firestore; user: User }) {
  const [records, setRecords] = useState<PortfolioRecord[]>([]);
  const [screen, setScreen] = useState<Screen>("overview");
  const [period, setPeriod] = useState<PeriodFilter>("30days");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [newRecordKind, setNewRecordKind] = useState<RecordKind | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<PortfolioRecord | null>(null);
  const [paymentRecord, setPaymentRecord] = useState<PortfolioRecord | null>(null);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [recordsAttempt, setRecordsAttempt] = useState(0);

  useEffect(() => {
    setRecordsLoading(true);
    setLoadError("");
    const timeoutId = window.setTimeout(() => {
      setRecordsLoading(false);
      setLoadError(
        "La conexión con Firebase está tardando más de lo esperado. Revisa tu conexión a internet e intenta de nuevo.",
      );
    }, 15000);
    const unsubscribe = watchRecords(
      db,
      user.uid,
      (nextRecords, fromCache) => {
        setRecords(nextRecords);
        if (!fromCache || nextRecords.length > 0) {
          window.clearTimeout(timeoutId);
          setRecordsLoading(false);
          setLoadError("");
        }
      },
      (error) => {
        window.clearTimeout(timeoutId);
        setLoadError(error.message);
        setRecordsLoading(false);
      },
    );
    return () => {
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [db, user.uid, recordsAttempt]);

  const filteredRecords = useMemo(() => {
    const now = new Date();
    let start = Number.NEGATIVE_INFINITY;
    let end = Number.POSITIVE_INFINITY;
    if (period === "7days") start = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    if (period === "30days") start = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    if (period === "custom" && rangeStart) start = new Date(rangeStart).getTime();
    if (period === "custom" && rangeEnd) end = new Date(rangeEnd).getTime();
    if (period !== "all" && period !== "custom") end = now.getTime();
    return records.filter((record) => {
      const created = new Date(record.createdAt).getTime();
      return created >= start && created <= end;
    });
  }, [period, rangeEnd, rangeStart, records]);

  const totals = useMemo(
    () =>
      filteredRecords.reduce(
        (summary, record) => {
          const profit = getProjectedProfit(record);
          summary.capital += record.capital;
          summary.profit += profit;
          summary.paid += getPaidTotal(record);
          summary.outstanding += getRemaining(record);
          if (record.kind === "perfume") {
            summary.perfumeCapital += record.capital;
            summary.perfumeProfit += profit;
          } else {
            summary.loanCapital += record.capital;
            summary.loanProfit += profit;
          }
          return summary;
        },
        {
          capital: 0,
          profit: 0,
          paid: 0,
          outstanding: 0,
          perfumeCapital: 0,
          perfumeProfit: 0,
          loanCapital: 0,
          loanProfit: 0,
        },
      ),
    [filteredRecords],
  );

  const visibleRecords = useMemo(
    () =>
      filteredRecords.filter((record) =>
        screen === "perfumes" ? record.kind === "perfume" : screen === "loans" ? record.kind === "loan" : true,
      ),
    [filteredRecords, screen],
  );

  const debtors = useMemo(
    () => records.filter((record) => getRemaining(record) > 0.01),
    [records],
  );
  const recordsUnavailable = recordsLoading || (Boolean(loadError) && records.length === 0);
  const displayName = user.displayName?.trim() || user.email?.split("@")[0] || "Mi cuenta";

  async function handleCreate(record: NewPortfolioRecord) {
    await createRecord(db, user.uid, record);
  }

  async function handlePayment(record: PortfolioRecord, installmentId: string, amount: number, paidAt: string) {
    await registerPayment(db, user.uid, record.id, installmentId, amount, paidAt);
    setPaymentRecord(null);
    setActionError("");
  }

  const screenTitle = screen === "overview" ? "Resumen de cartera" : screen === "perfumes" ? "Ventas de perfumes" : "Préstamos";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Logo />
          <span>Aroma <i>&amp;</i> Cartera</span>
        </div>
        <div className="sidebar-label">MENÚ PRINCIPAL</div>
        <nav className="main-nav" aria-label="Navegación principal">
          <button className={`nav-item${screen === "overview" ? " active" : ""}`} onClick={() => setScreen("overview")}><LayoutDashboard size={18} /> Resumen</button>
          <button className={`nav-item${screen === "perfumes" ? " active" : ""}`} onClick={() => setScreen("perfumes")}><Package size={18} /> Perfumes</button>
          <button className={`nav-item${screen === "loans" ? " active" : ""}`} onClick={() => setScreen("loans")}><HandCoins size={18} /> Préstamos</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <Sparkles size={17} />
            <strong>Un paso a la vez</strong>
            <span>Registra cada abono para mantener tu cartera al día.</span>
          </div>
          <div className="account-row">
            <div className="avatar">{displayName.slice(0, 1).toUpperCase()}</div>
            <div className="account-copy"><strong>{displayName}</strong><span>Mi cuenta</span></div>
            <button className="icon-button logout-button" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={() => void signOut(auth)}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <div className="breadcrumb">MI NEGOCIO <ChevronRight size={13} /> {screenTitle.toUpperCase()}</div>
            <h1>{screenTitle}</h1>
          </div>
          <div className="topbar-actions">
            <span className="today-label"><CalendarDays size={16} />{new Intl.DateTimeFormat("es-NI", { dateStyle: "long" }).format(new Date())}</span>
            <button className="button button-dark top-add" onClick={() => setNewRecordKind(screen === "loans" ? "loan" : "perfume")}><Plus size={17} /> Nuevo {screen === "loans" ? "préstamo" : "registro"}</button>
          </div>
        </header>

        <section className="page-body">
          {loadError && (
            <div className="inline-message error-message page-alert">
              <AlertCircle size={17} />
              <span>No se pudieron cargar tus registros: {loadError}</span>
              <button
                className="button button-light button-small"
                onClick={() => setRecordsAttempt((attempt) => attempt + 1)}
              >
                Reintentar
              </button>
            </div>
          )}
          {actionError && <div className="inline-message error-message page-alert">{actionError}<button className="dismiss-alert" onClick={() => setActionError("")} aria-label="Cerrar"><X size={15} /></button></div>}
          {recordsLoading && (
            <div className="loading-banner"><LoaderCircle className="spin" size={17} /> Cargando tus datos; puedes usar el panel mientras se sincronizan.</div>
          )}
          <>
              <div className="greeting-row">
                <div>
                  <p className="eyebrow">{screen === "overview" ? "VISTA GENERAL" : "REGISTROS Y SEGUIMIENTO"}</p>
                  <h2>{screen === "overview" ? <>Hola, {displayName.split(" ")[0]} <span className="wave">✦</span></> : screenTitle}</h2>
                  <p className="muted">{screen === "overview" ? "Aquí tienes el estado de tus ventas, préstamos y cobros." : "Consulta saldos, fechas acordadas y abonos registrados."}</p>
                </div>
                <div className="filter-control">
                  <CalendarDays size={16} />
                  <select value={period} onChange={(event) => setPeriod(event.target.value as PeriodFilter)} aria-label="Filtrar por periodo">
                    <option value="30days">Últimos 30 días</option>
                    <option value="7days">Últimos 7 días</option>
                    <option value="all">Todo el tiempo</option>
                    <option value="custom">Elegir fechas</option>
                  </select>
                </div>
              </div>
              {period === "custom" && (
                <div className="date-filter">
                  <label>Desde <input type="datetime-local" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} /></label>
                  <label>Hasta <input type="datetime-local" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} /></label>
                  <span>El filtro usa la fecha y hora de cada venta o préstamo.</span>
                </div>
              )}

              {screen === "overview" && (
                <>
                  <section className="metrics-grid" aria-label="Indicadores de cartera">
                    <article className="metric-card metric-capital">
                      <div className="metric-top"><span>Capital invertido</span><span className="metric-icon"><Wallet size={18} /></span></div>
                      <strong>{recordsUnavailable ? "—" : money(totals.capital)}</strong>
                      <small>En perfumes y préstamos</small>
                      <div className="metric-accent" />
                    </article>
                    <article className="metric-card metric-profit">
                      <div className="metric-top"><span>Ganancia proyectada</span><span className="metric-icon"><TrendingUp size={18} /></span></div>
                      <strong>{recordsUnavailable ? "—" : money(totals.profit)}</strong>
                      <small>Al completar todos los cobros</small>
                      <div className="metric-accent" />
                    </article>
                    <article className="metric-card metric-outstanding">
                      <div className="metric-top"><span>Por cobrar</span><span className="metric-icon"><CircleDollarSign size={18} /></span></div>
                      <strong>{recordsUnavailable ? "—" : money(totals.outstanding)}</strong>
                      <small>Saldo pendiente de tus clientes</small>
                      <div className="metric-accent" />
                    </article>
                    <article className="metric-card metric-collected">
                      <div className="metric-top"><span>Total recaudado</span><span className="metric-icon"><ArrowDownLeft size={18} /></span></div>
                      <strong>{recordsUnavailable ? "—" : money(totals.paid)}</strong>
                      <small>Abonos registrados</small>
                      <div className="metric-accent" />
                    </article>
                  </section>
                  <section className="breakdown-row">
                    <div className="breakdown-title"><span className="breakdown-icon"><ReceiptText size={17} /></span><div><strong>Tu capital está trabajando</strong><span>Desglose del periodo seleccionado</span></div></div>
                    <div className="breakdown-item"><span>Perfumes</span><strong>{recordsUnavailable ? "—" : money(totals.perfumeCapital)}</strong><small>invertido</small></div>
                    <div className="breakdown-item"><span>Ganancia perfumes</span><strong>{recordsUnavailable ? "—" : money(totals.perfumeProfit)}</strong><small>proyectada</small></div>
                    <div className="breakdown-item"><span>Préstamos</span><strong>{recordsUnavailable ? "—" : money(totals.loanCapital)}</strong><small>capital prestado</small></div>
                    <div className="breakdown-item"><span>Ganancia préstamos</span><strong>{recordsUnavailable ? "—" : money(totals.loanProfit)}</strong><small>proyectada</small></div>
                    <div className="breakdown-item breakdown-profit"><span>Ganancia total</span><strong>{recordsUnavailable ? "—" : money(totals.profit)}</strong><small>proyectada</small></div>
                  </section>
                  <section className="content-grid">
                    <div className="panel debtors-panel">
                      <div className="panel-heading">
                        <div><h3>Personas que te deben</h3><p>Perfumes y préstamos pendientes</p></div>
                        <span className="count-badge">{recordsUnavailable ? "…" : debtors.length}</span>
                      </div>
                      {recordsLoading ? (
                        <div className="loading-card"><LoaderCircle className="spin" size={20} /> Cargando saldos...</div>
                      ) : loadError && records.length === 0 ? (
                        <div className="empty-compact"><div className="empty-icon"><AlertCircle size={20} /></div><strong>Datos no disponibles</strong><span>Reintenta la conexión para consultar tus saldos.</span></div>
                      ) : debtors.length === 0 ? (
                        <div className="empty-compact"><div className="empty-icon success"><CheckCircle2 size={20} /></div><strong>Todo al día</strong><span>No hay saldos pendientes en este periodo.</span></div>
                      ) : (
                        <div className="debtor-list">
                          {debtors.map((record) => (
                            <button className="debtor-row" key={record.id} onClick={() => setSelectedRecord(record)}>
                              <div className={`person-avatar ${record.kind}`}><UserRound size={16} /></div>
                              <div className="debtor-info"><strong>{record.customerName}</strong><span>{record.kind === "perfume" ? record.description : "Préstamo"} · {getRecordStatus(record) === "overdue" ? "Fuera de periodo" : "Pendiente"}</span></div>
                              <div className="debtor-balance"><strong>{money(getRemaining(record))}</strong><span>por cobrar</span></div>
                              <ChevronRight size={16} className="row-chevron" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="panel quick-panel">
                      <div className="panel-heading"><div><h3>Accesos rápidos</h3><p>Registra una nueva operación</p></div><Sparkles size={18} className="quick-sparkle" /></div>
                      <button className="quick-action" onClick={() => setNewRecordKind("perfume")}><span className="quick-icon perfume"><Package size={19} /></span><span><strong>Nueva venta de perfume</strong><small>Producto, proveedor y cuotas</small></span><ChevronRight size={17} /></button>
                      <button className="quick-action" onClick={() => setNewRecordKind("loan")}><span className="quick-icon loan"><HandCoins size={19} /></span><span><strong>Nuevo préstamo</strong><small>Capital, interés y plazo</small></span><ChevronRight size={17} /></button>
                      <div className="quick-tip"><Clock3 size={15} /><span>Registra los abonos el día que los recibas para mantener tus fechas al día.</span></div>
                    </div>
                  </section>
                </>
              )}

              <section className={`panel records-panel${screen === "overview" ? " overview-records" : ""}`}>
                <div className="panel-heading records-heading">
                  <div><h3>{screen === "overview" ? "Actividad reciente" : "Todos los registros"}</h3><p>{recordsLoading ? "Cargando cartera..." : recordsUnavailable ? "Datos no disponibles" : `${visibleRecords.length} ${visibleRecords.length === 1 ? "operación" : "operaciones"} en el periodo`}</p></div>
                  {screen !== "overview" && <button className="button button-light button-small" onClick={() => setNewRecordKind(screen === "loans" ? "loan" : "perfume")}><Plus size={16} /> Agregar</button>}
                </div>
                <RecordTable
                  records={screen === "overview" ? visibleRecords.slice(0, 6) : visibleRecords}
                  loading={recordsLoading}
                  loadError={Boolean(loadError) && records.length === 0}
                  onDetails={setSelectedRecord}
                  onPayment={(record) => { setActionError(""); setPaymentRecord(record); }}
                />
              </section>
          </>
        </section>
      </main>

      {newRecordKind && (
        <RecordForm
          kind={newRecordKind}
          onClose={() => setNewRecordKind(null)}
          onSave={async (record) => { await handleCreate(record); setNewRecordKind(null); }}
        />
      )}
      {selectedRecord && (
        <RecordDetails
          record={selectedRecord}
          onClose={() => setSelectedRecord(null)}
          onPayment={() => { setPaymentRecord(selectedRecord); setSelectedRecord(null); }}
        />
      )}
      {paymentRecord && (
        <PaymentForm
          record={paymentRecord}
          onClose={() => setPaymentRecord(null)}
          onSave={handlePayment}
        />
      )}
    </div>
  );
}

function RecordTable({
  records,
  loading,
  loadError,
  onDetails,
  onPayment,
}: {
  records: PortfolioRecord[];
  loading: boolean;
  loadError: boolean;
  onDetails: (record: PortfolioRecord) => void;
  onPayment: (record: PortfolioRecord) => void;
}) {
  if (records.length === 0) {
    if (loading) {
      return (
        <div className="loading-card"><LoaderCircle className="spin" size={22} /> Cargando registros...</div>
      );
    }

    if (loadError) {
      return (
        <div className="empty-table">
          <div className="empty-icon"><AlertCircle size={21} /></div>
          <strong>No se pudieron consultar tus registros</strong>
          <span>Revisa la conexión e intenta cargar los datos de nuevo.</span>
        </div>
      );
    }

    return (
      <div className="empty-table">
        <div className="empty-icon"><ReceiptText size={21} /></div>
        <strong>Aún no hay operaciones para mostrar</strong>
        <span>Cuando registres una venta o un préstamo aparecerán aquí.</span>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="records-table">
        <thead><tr><th>CLIENTE / ARTÍCULO</th><th>TIPO</th><th>CAPITAL</th><th>TOTAL ACORDADO</th><th>GANANCIA</th><th>SALDO PENDIENTE</th><th>ESTADO</th><th>FECHA Y HORA</th><th /></tr></thead>
        <tbody>
          {records.map((record) => {
            const remaining = getRemaining(record);
            const status = getRecordStatus(record);
            return (
              <tr key={record.id}>
                <td><button className="table-person" onClick={() => onDetails(record)}><span className={`table-avatar ${record.kind}`}>{record.kind === "perfume" ? <Package size={15} /> : <HandCoins size={15} />}</span><span><strong>{record.customerName}</strong><small>{record.description}</small></span></button></td>
                <td><span className={`type-chip ${record.kind}`}>{record.kind === "perfume" ? "Perfume" : `Préstamo · ${getInterestLevel(record).toUpperCase()}`}</span></td>
                <td>{money(record.capital)}</td>
                <td className="strong-cell">{money(record.totalDue)}</td>
                <td className={getProjectedProfit(record) < 0 ? "negative-amount" : "profit-cell"}>{money(getProjectedProfit(record))}</td>
                <td className={remaining > 0.01 ? "balance-cell" : "muted-cell"}>{money(remaining)}</td>
                <td><StatusBadge status={status} /></td>
                <td className="date-cell">{dateTime(record.createdAt)}</td>
                <td><div className="row-actions"><button className="icon-button details-action" aria-label="Ver detalle" title="Ver detalle" onClick={() => onDetails(record)}><ChevronRight size={17} /></button>{remaining > 0.01 && <button className="button button-light collect-button" onClick={() => onPayment(record)}><Plus size={14} /> Abono</button>}</div></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function StatusBadge({ status }: { status: "paid" | "overdue" | "active" }) {
  if (status === "paid") return <span className="status-badge paid"><CheckCircle2 size={13} /> Pagado</span>;
  if (status === "overdue") return <span className="status-badge overdue"><AlertCircle size={13} /> Fuera de periodo</span>;
  return <span className="status-badge active"><Clock3 size={13} /> Vigente</span>;
}

function RecordForm({
  kind,
  onClose,
  onSave,
}: {
  kind: RecordKind;
  onClose: () => void;
  onSave: (record: NewPortfolioRecord) => Promise<void>;
}) {
  const [customerName, setCustomerName] = useState("");
  const [description, setDescription] = useState("");
  const [supplier, setSupplier] = useState("");
  const [capital, setCapital] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [interestRate, setInterestRate] = useState("10");
  const [termMonths, setTermMonths] = useState("1");
  const [installmentCount, setInstallmentCount] = useState("2");
  const [frequency, setFrequency] = useState<LoanFrequency>("monthly");
  const [interestMethod, setInterestMethod] = useState<LoanInterestMethod>("flat");
  const [cashSale, setCashSale] = useState(false);
  const [createdAt, setCreatedAt] = useState(() => toDateTimeLocal(new Date()));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const principal = Number(capital);
  const term = kind === "perfume" && cashSale ? 0 : Number(termMonths);
  const rate = Number(interestRate);
  const count =
    kind === "loan"
      ? frequency === "monthly"
        ? term
        : term * 2
      : cashSale
        ? 1
        : Number(installmentCount);
  const loanSchedule = useMemo(() => {
    if (
      kind !== "loan" ||
      !Number.isFinite(principal) ||
      principal <= 0 ||
      !Number.isFinite(rate) ||
      rate < 0 ||
      !Number.isFinite(principal * (rate / 100)) ||
      !Number.isInteger(term) ||
      term < 1 ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > Math.floor(roundMoney(principal) * 100)
    ) {
      return null;
    }

    const startDate = new Date(createdAt);
    if (Number.isNaN(startDate.getTime())) return null;

    return createLoanSchedule(principal, rate, term, frequency, interestMethod, startDate);
  }, [createdAt, count, frequency, interestMethod, kind, principal, rate, term]);
  const totalDue =
    kind === "perfume"
      ? Number(salePrice)
      : loanSchedule?.totalDue ?? 0;
  const projectedProfit = roundMoney(totalDue - principal);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (
      !Number.isFinite(principal) ||
      principal <= 0 ||
      !Number.isInteger(term) ||
      (kind === "loan" || !cashSale ? term < 1 : term !== 0)
    ) {
      setError("Ingresa un capital válido y un plazo entero de al menos un mes.");
      return;
    }
    if (!Number.isFinite(totalDue) || totalDue <= 0 || (kind === "loan" && !loanSchedule)) {
      setError(kind === "perfume" ? "El precio de venta debe ser mayor que cero." : "Revisa la tasa de interés ingresada.");
      return;
    }
    if (!Number.isInteger(count) || count < 1) {
      setError("El número de cuotas debe ser un entero mayor que cero.");
      return;
    }
    const startDate = new Date(createdAt);
    if (Number.isNaN(startDate.getTime())) {
      setError("Ingresa una fecha y hora válidas.");
      return;
    }

    setSaving(true);
    try {
      const normalizedTotal = roundMoney(totalDue);
      const record: NewPortfolioRecord = {
        kind,
        customerName: customerName.trim(),
        description: description.trim(),
        supplier: supplier.trim(),
        capital: roundMoney(principal),
        totalDue: normalizedTotal,
        interestRate: kind === "loan" ? rate : 0,
        ...(kind === "loan" ? { interestMethod } : {}),
        termMonths: term,
        frequency: kind === "loan" ? frequency : "custom",
        createdAt: startDate.toISOString(),
        installments:
          kind === "loan" && loanSchedule
            ? loanSchedule.installments
            : createInstallments(normalizedTotal, count, startDate, term),
        transactions: [],
      };
      await onSave(record);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar el registro.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} wide>
      <div className="modal-heading">
        <span className={`modal-icon ${kind}`} >{kind === "perfume" ? <Package size={20} /> : <HandCoins size={20} />}</span>
        <div><span className="eyebrow">NUEVA OPERACIÓN</span><h2>{kind === "perfume" ? "Registrar venta de perfume" : "Registrar préstamo"}</h2><p>Deja anotados los datos y las fechas acordadas.</p></div>
        <button className="icon-button modal-close" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
      </div>
      <form className="modal-form" onSubmit={submit}>
        <div className="form-section-label">DATOS DEL CLIENTE</div>
        <div className="form-grid">
          <label className="field span-two"><span>Nombre del cliente / deudor</span><input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required placeholder="Nombre completo" /></label>
          <label className="field"><span>{kind === "perfume" ? "Perfume vendido" : "Concepto (opcional)"}</span><input value={description} onChange={(event) => setDescription(event.target.value)} required={kind === "perfume"} placeholder={kind === "perfume" ? "Marca o nombre del perfume" : "Ej. capital de trabajo"} /></label>
          {kind === "perfume" && <label className="field"><span>Dónde lo compraste</span><input value={supplier} onChange={(event) => setSupplier(event.target.value)} placeholder="Proveedor o tienda" /></label>}
        </div>

        <div className="form-section-label">MONTOS Y CONDICIONES</div>
        <div className="form-grid">
          <label className="field"><span>{kind === "perfume" ? "Costo del perfume" : "Monto prestado"}</span><div className="currency-input"><span>C$</span><input value={capital} onChange={(event) => setCapital(event.target.value)} type="number" min="0.01" step="0.01" required placeholder="0.00" /></div></label>
          {kind === "perfume" ? (
            <label className="field"><span>Precio de venta acordado</span><div className="currency-input"><span>C$</span><input value={salePrice} onChange={(event) => setSalePrice(event.target.value)} type="number" min="0.01" step="0.01" required placeholder="0.00" /></div></label>
          ) : (
            <>
              <label className="field"><span>Nivel de interés</span><select value={interestMethod} onChange={(event) => setInterestMethod(event.target.value as LoanInterestMethod)}><option value="flat">ALTO · interés normal fijo</option><option value="declining">BAJO · saldo pendiente, cuota fija</option></select><small>El nivel identifica el método acordado para esta persona.</small></label>
              <label className="field"><span>Tasa mensual acordada</span><div className="suffix-input"><input value={interestRate} onChange={(event) => setInterestRate(event.target.value)} type="number" min="0" step="0.01" required /><span>% / mes</span></div><small>{frequency === "biweekly" ? "Para cuotas quincenales se aplica la mitad de esta tasa en cada quincena." : "La tasa se aplica cada mes."}</small></label>
            </>
          )}
          {kind === "perfume" && (
            <label className="field span-two"><span>Forma de pago</span><select value={cashSale ? "cash" : "installments"} onChange={(event) => setCashSale(event.target.value === "cash")}><option value="installments">A crédito, en cuotas</option><option value="cash">De contado, pago inmediato</option></select></label>
          )}
          {(!cashSale || kind === "loan") && <label className="field"><span>Plazo de pago</span><div className="suffix-input"><input value={termMonths} onChange={(event) => setTermMonths(event.target.value)} type="number" min="1" step="1" required /><span>meses</span></div></label>}
          {kind === "perfume" && !cashSale ? (
            <label className="field"><span>Número de cuotas</span><input value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} type="number" min="1" step="1" required /><small>La última cuota vence al final del plazo.</small></label>
          ) : kind === "loan" ? (
            <label className="field"><span>Frecuencia de pago</span><select value={frequency} onChange={(event) => setFrequency(event.target.value as LoanFrequency)}><option value="monthly">Mensual</option><option value="biweekly">Quincenal</option></select></label>
          ) : cashSale ? <div className="cash-note span-two"><CheckCircle2 size={16} /><span>El pago completo vence en la fecha y hora de venta.</span></div> : null}
          <label className="field span-two"><span>Fecha y hora de inicio</span><input value={createdAt} onChange={(event) => setCreatedAt(event.target.value)} type="datetime-local" required /></label>
        </div>

        <div className="calculation-box">
          <div className="calculation-title"><Sparkles size={16} /> Resumen del acuerdo</div>
          {kind === "loan" && <div className="calculation-row"><span>{interestMethod === "flat" ? `Interés total (${rate || 0}% × ${term || 0} ${Number(term) === 1 ? "mes" : "meses"})` : "Interés total sobre saldo pendiente"}</span><strong>{money(Math.max(0, projectedProfit))}</strong></div>}
          <div className="calculation-row"><span>{kind === "perfume" ? "Ganancia estimada en la venta" : "Total acordado a pagar"}</span><strong className={projectedProfit < 0 ? "negative-amount" : ""}>{money(kind === "perfume" ? projectedProfit : totalDue)}</strong></div>
          {kind === "loan" && <div className="calculation-row"><span>Cuotas {frequency === "monthly" ? "mensuales" : "quincenales"} ({count || 0})</span><strong>{money(loanSchedule?.installments[0]?.amount ?? 0)} c/u</strong></div>}
          {kind === "perfume" && !cashSale && <div className="calculation-row"><span>Cuotas distribuidas en el plazo</span><strong>{count > 0 ? money(totalDue / count) : money(0)} c/u · {count || 0} cuotas</strong></div>}
          {cashSale && <div className="calculation-row"><span>Pago de contado</span><strong>{money(totalDue)} en la fecha de venta</strong></div>}
          {!cashSale && <p className="calculation-note">Las fechas se distribuyen uniformemente desde la fecha de inicio hasta el final del plazo. La última cuota ajusta cualquier diferencia de centavos.</p>}
        </div>
        {error && <div className="inline-message error-message"><AlertCircle size={16} />{error}</div>}
        <div className="modal-actions"><button type="button" className="button button-light" onClick={onClose}>Cancelar</button><button type="submit" className="button button-dark" disabled={saving}>{saving ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}{saving ? "Guardando..." : "Guardar operación"}</button></div>
      </form>
    </Modal>
  );
}

function RecordDetails({
  record,
  onClose,
  onPayment,
}: {
  record: PortfolioRecord;
  onClose: () => void;
  onPayment: () => void;
}) {
  const remaining = getRemaining(record);
  const paid = getPaidTotal(record);
  const sortedTransactions = [...record.transactions].sort((a, b) => b.paidAt.localeCompare(a.paidAt));

  return (
    <Modal onClose={onClose} wide>
      <div className="modal-heading">
        <span className={`modal-icon ${record.kind}`}>{record.kind === "perfume" ? <Package size={20} /> : <HandCoins size={20} />}</span>
        <div><span className="eyebrow">DETALLE DE OPERACIÓN</span><h2>{record.customerName}</h2><p>{record.description || "Préstamo"} · {record.kind === "perfume" ? "Venta de perfume" : "Préstamo"}</p></div>
        <button className="icon-button modal-close" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
      </div>
      <div className="detail-summary">
        <div><span>Capital</span><strong>{money(record.capital)}</strong></div>
        <div><span>Ganancia proyectada</span><strong className={getProjectedProfit(record) < 0 ? "negative-amount" : "positive-amount"}>{money(getProjectedProfit(record))}</strong></div>
        <div><span>Pagado</span><strong>{money(paid)}</strong></div>
        <div><span>Saldo pendiente</span><strong>{money(remaining)}</strong></div>
      </div>
      <div className="detail-meta">
        <span><CalendarDays size={15} /> Inicio: {dateTime(record.createdAt)}</span>
        {record.kind === "perfume" && record.supplier && <span><Package size={15} /> Proveedor: {record.supplier}</span>}
        {record.kind === "loan" && <span><TrendingUp size={15} /> Nivel {getInterestLevel(record).toUpperCase()} · {record.interestRate}% mensual · {record.termMonths} {record.termMonths === 1 ? "mes" : "meses"}</span>}
      </div>
      <div className="detail-section">
        <div className="detail-section-head"><div><h3>Plan de cuotas</h3><p>{record.installments.length} cuotas · vencimientos acordados</p></div>{remaining > 0.01 && <button className="button button-dark button-small" onClick={onPayment}><Plus size={15} /> Registrar abono</button>}</div>
        <div className="installment-list">
          {record.installments.map((installment, index) => {
            const lateInterest = getInstallmentLateInterest(record, installment);
            const openAmount = getInstallmentBalance(record, installment);
            const isPaid = openAmount <= 0.01;
            const isLate = !isPaid && new Date(installment.dueAt).getTime() < new Date().setHours(0, 0, 0, 0);
            return (
              <div className="installment-row" key={installment.id}>
                <span className={`installment-number${isPaid ? " completed" : ""}`}>{isPaid ? <Check size={14} /> : String(index + 1).padStart(2, "0")}</span>
                <div className="installment-info"><strong>Cuota {index + 1}</strong><span>Vence {dateTime(installment.dueAt)}</span></div>
                <div className="installment-amount"><strong>{money(installment.amount)}</strong><span>{isPaid ? "Pagada" : `Pendiente ${money(openAmount)}`}</span>{lateInterest > 0.01 && <small>Mora: {money(lateInterest)}</small>}</div>
                {isLate && <span className="status-badge overdue small-status"><AlertCircle size={12} /> Fuera de periodo</span>}
                {isPaid && <span className="status-badge paid small-status"><CheckCircle2 size={12} /> Completa</span>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="detail-section history-section">
        <div className="detail-section-head"><div><h3>Historial de abonos</h3><p>Fechas y montos recibidos</p></div></div>
        {sortedTransactions.length === 0 ? <div className="empty-history">Todavía no se registran abonos.</div> : (
          <div className="transaction-list">
            {sortedTransactions.map((transaction) => {
              const timing = getPaymentTiming(transaction, record.installments);
              const installmentNumber = record.installments.findIndex((item) => item.id === transaction.installmentId) + 1;
              return <div className="transaction-row" key={transaction.id}><span className="transaction-icon"><ArrowDownLeft size={16} /></span><div><strong>Abono a cuota {installmentNumber}</strong><span>{dateTime(transaction.paidAt)}{transaction.lateInterestPaid ? ` · Mora ${money(transaction.lateInterestPaid)}` : ""}</span></div><strong className="transaction-amount">{money(transaction.amount)}</strong><span className={`timing-label ${timing}`}>{timing === "late" ? "Fuera de periodo" : timing === "early" ? "Anticipado" : "En fecha"}</span></div>;
            })}
          </div>
        )}
      </div>
      <div className="detail-footer"><StatusBadge status={getRecordStatus(record)} /><span>Ganancia estimada: {money(getProjectedProfit(record))}</span></div>
    </Modal>
  );
}

function PaymentForm({
  record,
  onClose,
  onSave,
}: {
  record: PortfolioRecord;
  onClose: () => void;
  onSave: (record: PortfolioRecord, installmentId: string, amount: number, paidAt: string) => Promise<void>;
}) {
  const [paidAt, setPaidAt] = useState(() => toDateTimeLocal(new Date()));
  const paymentDate = new Date(paidAt);
  const effectivePaymentDate = Number.isNaN(paymentDate.getTime()) ? new Date() : paymentDate;
  const availableInstallments = record.installments.filter(
    (item) => getInstallmentBalance(record, item, effectivePaymentDate) > 0.01,
  );
  const firstInstallment = availableInstallments[0];
  const [installmentId, setInstallmentId] = useState(firstInstallment?.id ?? "");
  const [amount, setAmount] = useState(firstInstallment ? String(getInstallmentBalance(record, firstInstallment, effectivePaymentDate)) : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const selectedInstallment = availableInstallments.find((item) => item.id === installmentId);
  const outstanding = selectedInstallment
    ? getInstallmentBalance(record, selectedInstallment, effectivePaymentDate)
    : 0;
  const lateInterest = selectedInstallment
    ? getInstallmentLateInterest(record, selectedInstallment, effectivePaymentDate)
    : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsedAmount = Number(amount);
    const parsedDate = new Date(paidAt);
    if (!selectedInstallment) {
      setError("Selecciona una cuota pendiente.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > outstanding + 0.01) {
      setError(`El abono debe ser mayor que cero y no superar ${money(outstanding)}.`);
      return;
    }
    if (Number.isNaN(parsedDate.getTime())) {
      setError("Ingresa una fecha y hora válidas.");
      return;
    }
    setSaving(true);
    try {
      await onSave(record, installmentId, parsedAmount, parsedDate.toISOString());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo registrar el abono.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="modal-heading">
        <span className="modal-icon payment"><ArrowDownLeft size={20} /></span>
        <div><span className="eyebrow">ENTRADA DE DINERO</span><h2>Registrar abono</h2><p>{record.customerName} · {record.description || "Préstamo"}</p></div>
        <button className="icon-button modal-close" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
      </div>
      <form className="modal-form payment-form" onSubmit={submit}>
        <label className="field"><span>Aplicar a la cuota</span><select value={installmentId} onChange={(event) => { const nextId = event.target.value; setInstallmentId(nextId); const next = availableInstallments.find((item) => item.id === nextId); setAmount(next ? String(getInstallmentBalance(record, next, effectivePaymentDate)) : ""); }} required>
          {availableInstallments.map((installment) => <option value={installment.id} key={installment.id}>Cuota {record.installments.findIndex((item) => item.id === installment.id) + 1} · pendiente {money(getInstallmentBalance(record, installment, effectivePaymentDate))} · vence {dateOnly(installment.dueAt)}</option>)}
        </select></label>
        <div className="form-grid">
          <label className="field"><span>Monto recibido</span><div className="currency-input"><span>C$</span><input value={amount} onChange={(event) => setAmount(event.target.value)} type="number" min="0.01" max={outstanding} step="0.01" required /></div><small>Saldo de esta cuota: {money(outstanding)}{lateInterest > 0.01 ? ` (incluye mora ${money(lateInterest)})` : ""}</small></label>
          <label className="field"><span>Fecha y hora del pago</span><input value={paidAt} onChange={(event) => setPaidAt(event.target.value)} type="datetime-local" required /></label>
        </div>
        <div className="payment-reminder"><Clock3 size={17} /><span>{record.kind === "loan" ? "La mora se calcula proporcionalmente por día desde el día siguiente al vencimiento, según el nivel acordado." : <>Si el abono se registra después del vencimiento, quedará marcado como <strong>Fuera de periodo</strong>.</>}</span></div>
        {error && <div className="inline-message error-message"><AlertCircle size={16} />{error}</div>}
        <div className="modal-actions"><button type="button" className="button button-light" onClick={onClose}>Cancelar</button><button type="submit" className="button button-dark" disabled={saving || availableInstallments.length === 0}>{saving ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}{saving ? "Guardando..." : "Confirmar abono"}</button></div>
      </form>
    </Modal>
  );
}

function Modal({ children, onClose, wide = false }: { children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`modal-card${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true">
        {children}
      </section>
    </div>
  );
}

export default App;
