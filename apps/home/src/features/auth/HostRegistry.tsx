import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { HomeHostRecord, HostChangeInput, HostCredentialRefScheme } from "@devmoter/contracts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { MessageKey } from "../../i18n/messages.ts";
import { AuthApiError, approveHost, listHosts, registerHost, requestHostChange, requestHostRevoke } from "../../services/auth-api.ts";

function hostErrorKey(error: unknown): MessageKey {
  const code = error instanceof AuthApiError ? error.code : "";
  switch (code) {
    case "credential-ref-in-use": return "auth.hostError.credentialInUse";
    case "approval-expired": return "auth.hostError.approvalExpired";
    case "approval-mismatch":
    case "approval-not-found": return "auth.hostError.approvalMismatch";
    case "host-not-approved": return "auth.hostError.notApproved";
    case "host-owner-mismatch": return "auth.hostError.ownerMismatch";
    case "owner-sign-in-required": return "auth.hostError.signIn";
    default: return "auth.hostError.failed";
  }
}

const lines = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

function HostItem({ host, when, onDone, onError }: { host: HomeHostRecord; when: (iso: string) => string; onDone: () => void; onError: (key: MessageKey) => void }) {
  const { t } = useI18n();
  const [changeName, setChangeName] = useState(host.displayName);
  const [changeEndpoints, setChangeEndpoints] = useState(host.endpoints.map((endpoint) => endpoint.origin).join("\n"));
  const [changeScheme, setChangeScheme] = useState<HostCredentialRefScheme>(host.credentialRef.scheme);
  const [changeReference, setChangeReference] = useState(host.credentialRef.reference);
  const [changeReason, setChangeReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const pending = host.pendingChange;
  const fail = (error: unknown) => onError(hostErrorKey(error));

  const approve = () => {
    if (!pending) return;
    approveHost(host.hostId, pending.approvalId).then(onDone, fail);
  };

  const submitChange = (event: FormEvent) => {
    event.preventDefault();
    const patch: HostChangeInput = { reason: changeReason.trim() };
    const nextName = changeName.trim();
    if (nextName && nextName !== host.displayName) patch.displayName = nextName;
    const nextEndpoints = lines(changeEndpoints);
    if (nextEndpoints.length > 0 && nextEndpoints.join("\n") !== host.endpoints.map((endpoint) => endpoint.origin).join("\n")) patch.endpoints = nextEndpoints;
    const nextReference = changeReference.trim();
    if (nextReference && (nextReference !== host.credentialRef.reference || changeScheme !== host.credentialRef.scheme)) {
      patch.credentialRef = { scheme: changeScheme, reference: nextReference };
    }
    requestHostChange(host.hostId, patch).then(() => {
      setChangeReason("");
      onDone();
    }, fail);
  };

  const submitRevoke = (event: FormEvent) => {
    event.preventDefault();
    requestHostRevoke(host.hostId, revokeReason.trim()).then(() => {
      setRevokeReason("");
      onDone();
    }, fail);
  };

  return (
    <article className="dm-host">
      <div className="dm-host__head">
        <strong>{host.displayName}</strong>
        <span className="dm-muted">{t(`auth.hostTrust.${host.trustState}` as MessageKey)}</span>
      </div>
      <dl className="dm-facts">
        <dt>{t("auth.hostHostId")}</dt>
        <dd><code className="dm-host__id">{host.hostId}</code></dd>
        <dt>{t("auth.hostCredential")}</dt>
        <dd><code>{host.credentialRef.reference}</code></dd>
        <dt>{t("auth.hostApprovedEndpoints")}</dt>
        <dd>
          {host.endpoints.length === 0 ? <span className="dm-muted">{t("auth.hostNoEndpoints")}</span> : (
            <ul className="dm-host__endpoints">
              {host.endpoints.map((endpoint) => <li key={endpoint.id}><code>{endpoint.origin}</code></li>)}
            </ul>
          )}
        </dd>
        {host.approval ? (
          <>
            <dt>{t("auth.hostApprovedBy", { user: host.approval.approvedBy, time: when(host.approval.approvedAt) })}</dt>
            <dd>{host.approval.reason}</dd>
          </>
        ) : null}
      </dl>
      {pending ? (
        <div className="dm-host__pending">
          <p>{t("auth.hostPending", { kind: t(`auth.hostKind.${pending.kind}` as MessageKey), time: when(pending.expiresAt) })}</p>
          <p className="dm-muted">{pending.reason}</p>
          {pending.endpoints ? <p className="dm-muted">{pending.endpoints.join(" / ")}</p> : null}
          <button type="button" className="dm-button dm-button--primary" onClick={approve}>{t("auth.hostApprove")}</button>
        </div>
      ) : null}
      {host.trustState === "approved" ? (
        <>
          <details>
            <summary>{t("auth.hostChange")}</summary>
            <form className="dm-hosts__form" onSubmit={submitChange}>
              <label className="dm-field"><span>{t("auth.hostName")}</span><input value={changeName} maxLength={120} onChange={(e) => setChangeName(e.target.value)} /></label>
              <label className="dm-field"><span>{t("auth.hostEndpoints")}</span><textarea value={changeEndpoints} rows={2} onChange={(e) => setChangeEndpoints(e.target.value)} /></label>
              <label className="dm-field"><span>{t("auth.hostCredentialScheme")}</span>
                <select value={changeScheme} onChange={(e) => setChangeScheme(e.target.value as HostCredentialRefScheme)}>
                  <option value="vault">vault</option>
                  <option value="security-agent">security-agent</option>
                </select>
              </label>
              <label className="dm-field"><span>{t("auth.hostCredentialRef")}</span><input value={changeReference} maxLength={200} onChange={(e) => setChangeReference(e.target.value)} /></label>
              <label className="dm-field"><span>{t("auth.hostReason")}</span><input value={changeReason} maxLength={200} required onChange={(e) => setChangeReason(e.target.value)} /></label>
              <p className="dm-muted">{t("auth.hostChangeHint")}</p>
              <button type="submit" className="dm-button">{t("auth.hostChange")}</button>
            </form>
          </details>
          <details>
            <summary>{t("auth.hostRevoke")}</summary>
            <form className="dm-hosts__form" onSubmit={submitRevoke}>
              <label className="dm-field"><span>{t("auth.hostReason")}</span><input value={revokeReason} maxLength={200} required onChange={(e) => setRevokeReason(e.target.value)} /></label>
              <button type="submit" className="dm-button dm-auth__danger">{t("auth.hostRevoke")}</button>
            </form>
          </details>
        </>
      ) : null}
    </article>
  );
}

/** Owner-bound remote host registry inside the Authentication Center (#531). */
export function HostRegistry() {
  const { t, locale } = useI18n();
  const [hosts, setHosts] = useState<HomeHostRecord[] | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [name, setName] = useState("");
  const [endpoints, setEndpoints] = useState("");
  const [scheme, setScheme] = useState<HostCredentialRefScheme>("vault");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const when = (iso: string) => (iso ? date.format(new Date(iso)) : "-");
  const load = useCallback(() => {
    listHosts().then((list) => {
      setHosts(list);
      setError(null);
    }).catch((error: unknown) => setError(hostErrorKey(error)));
  }, []);
  useEffect(load, [load]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    registerHost({ displayName: name.trim(), endpoints: lines(endpoints), credentialRef: { scheme, reference: reference.trim() }, reason: reason.trim() }).then(() => {
      setName("");
      setEndpoints("");
      setReference("");
      setReason("");
      load();
    }, (error: unknown) => setError(hostErrorKey(error)));
  };

  return (
    <div className="dm-card dm-hosts">
      <h2>{t("auth.hosts")}</h2>
      <p className="dm-muted">{t("auth.hostsIntro")}</p>
      {error ? <p className="dm-login__error" role="alert">{t(error)}</p> : null}
      {hosts === null ? <p className="dm-muted">{t("overview.connecting")}</p> : hosts.length === 0 ? (
        <p className="dm-muted">{t("auth.hostsEmpty")}</p>
      ) : (
        <div className="dm-hosts__list">
          {hosts.map((host) => (
            <HostItem key={`${host.hostId}:${host.updatedAt}`} host={host} when={when} onDone={load} onError={setError} />
          ))}
        </div>
      )}
      <details>
        <summary>{t("auth.hostRegister")}</summary>
        <form className="dm-hosts__form" onSubmit={submit}>
          <label className="dm-field"><span>{t("auth.hostName")}</span><input value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} /></label>
          <label className="dm-field"><span>{t("auth.hostEndpoints")}</span><textarea value={endpoints} rows={2} required onChange={(e) => setEndpoints(e.target.value)} /></label>
          <label className="dm-field"><span>{t("auth.hostCredentialScheme")}</span>
            <select value={scheme} onChange={(e) => setScheme(e.target.value as HostCredentialRefScheme)}>
              <option value="vault">vault</option>
              <option value="security-agent">security-agent</option>
            </select>
          </label>
          <label className="dm-field"><span>{t("auth.hostCredentialRef")}</span><input value={reference} maxLength={200} required placeholder="vault:hosts/pc/vault-secret" onChange={(e) => setReference(e.target.value)} /></label>
          <label className="dm-field"><span>{t("auth.hostReason")}</span><input value={reason} maxLength={200} required onChange={(e) => setReason(e.target.value)} /></label>
          <button type="submit" className="dm-button dm-button--primary">{t("auth.hostRequest")}</button>
        </form>
      </details>
    </div>
  );
}
